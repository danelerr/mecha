//! Mecha's cover program.
//!
//! Each cover is a pm-AMM market. Without this program the house wallet creates the market, so pm-AMM lets the
//! house alone resolve it, and nothing on chain stops a NO after a touch. Here the market is created by this
//! program's address (a PDA), so only this program can resolve it, and it resolves by a rule:
//!
//! - `create_cover` (house only): creates the pm-AMM market with the program's PDA as its authority, and a cover
//!   record with the market's end.
//! - `report_touch` (keeper only): records that the price touched the level, before the market ends. Once
//!   recorded it cannot be changed or removed.
//! - `resolve` (anyone, after the end): YES if a touch was recorded, NO otherwise.
//!
//! The keeper is still trusted to report a touch that happened. It can no longer keep the payout from a
//! trader after reporting one. Liquidity, buys and claims go straight to pm-AMM, as before.

use solana_program::{
    account_info::{next_account_info, AccountInfo},
    clock::Clock,
    entrypoint::ProgramResult,
    instruction::{AccountMeta, Instruction},
    msg,
    program::{invoke, invoke_signed},
    program_error::ProgramError,
    pubkey,
    pubkey::Pubkey,
    rent::Rent,
    system_instruction,
    sysvar::Sysvar,
};

#[cfg(not(feature = "no-entrypoint"))]
solana_program::entrypoint!(process_instruction);

pub const PM_AMM: Pubkey = pubkey!("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
/// The house: the only wallet that opens covers and reports touches.
pub const KEEPER: Pubkey = pubkey!("GWjF59Yu3SeKAzoVFn5RUTtmsZqj1mY5TuUDa97BMrDq");

const AUTHORITY_SEED: &[u8] = b"authority";
const COVER_SEED: &[u8] = b"cover";
const COVER_TAG: &[u8; 8] = b"mechacov";
const COVER_LEN: usize = 8 + 32 + 8 + 1 + 8 + 8 + 1 + 1; // tag, market, end_ts, touched, price, touch_ts, resolved, bump
/// Lamports the authority keeps to pay rent for each new market's accounts (market, two mints, vault, metadata).
const AUTHORITY_FLOAT: u64 = 60_000_000;

const IX_INITIALIZE_MARKET: [u8; 8] = [35, 35, 189, 193, 155, 48, 170, 203];
const IX_RESOLVE_MARKET: [u8; 8] = [155, 23, 80, 173, 46, 74, 23, 239];
const SIDE_YES: u8 = 0;
const SIDE_NO: u8 = 1;

#[derive(Debug)]
#[repr(u32)]
pub enum MechaError {
    NotKeeper = 1,
    WrongAccount,
    BadData,
    Ended,
    AlreadyTouched,
    NotEnded,
    AlreadyResolved,
}
impl From<MechaError> for ProgramError {
    fn from(e: MechaError) -> Self {
        ProgramError::Custom(e as u32)
    }
}

pub struct Cover {
    pub market: Pubkey,
    pub end_ts: i64,
    pub touched: bool,
    pub touch_price_micro: u64,
    pub touch_ts: i64,
    pub resolved: bool,
    pub bump: u8,
}

impl Cover {
    fn write(&self, data: &mut [u8]) {
        data[0..8].copy_from_slice(COVER_TAG);
        data[8..40].copy_from_slice(self.market.as_ref());
        data[40..48].copy_from_slice(&self.end_ts.to_le_bytes());
        data[48] = self.touched as u8;
        data[49..57].copy_from_slice(&self.touch_price_micro.to_le_bytes());
        data[57..65].copy_from_slice(&self.touch_ts.to_le_bytes());
        data[65] = self.resolved as u8;
        data[66] = self.bump;
    }
    pub fn read(data: &[u8]) -> Result<Self, ProgramError> {
        if data.len() < COVER_LEN || &data[0..8] != COVER_TAG {
            return Err(MechaError::BadData.into());
        }
        Ok(Cover {
            market: Pubkey::new_from_array(data[8..40].try_into().unwrap()),
            end_ts: i64::from_le_bytes(data[40..48].try_into().unwrap()),
            touched: data[48] == 1,
            touch_price_micro: u64::from_le_bytes(data[49..57].try_into().unwrap()),
            touch_ts: i64::from_le_bytes(data[57..65].try_into().unwrap()),
            resolved: data[65] == 1,
            bump: data[66],
        })
    }
}

fn take<const N: usize>(data: &[u8], at: &mut usize) -> Result<[u8; N], ProgramError> {
    let bytes = data.get(*at..*at + N).ok_or(MechaError::BadData)?;
    *at += N;
    Ok(bytes.try_into().unwrap())
}

pub fn process_instruction(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    match data.first() {
        Some(0) => create_cover(program_id, accounts, &data[1..]),
        Some(1) => report_touch(program_id, accounts, &data[1..]),
        Some(2) => resolve(program_id, accounts),
        _ => Err(MechaError::BadData.into()),
    }
}

/// data: market_id u64, end_ts i64, initial_price_bps u16, name_len u32, name bytes
fn create_cover(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let it = &mut accounts.iter();
    let keeper = next_account_info(it)?;
    let authority = next_account_info(it)?;
    let cover = next_account_info(it)?;
    let pm_amm = next_account_info(it)?;
    let market = next_account_info(it)?;
    let collateral_mint = next_account_info(it)?;
    let yes_mint = next_account_info(it)?;
    let no_mint = next_account_info(it)?;
    let vault = next_account_info(it)?;
    let yes_metadata = next_account_info(it)?;
    let no_metadata = next_account_info(it)?;
    let token_metadata_program = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    let token_program = next_account_info(it)?;
    let rent_sysvar = next_account_info(it)?;

    if *keeper.key != KEEPER || !keeper.is_signer {
        return Err(MechaError::NotKeeper.into());
    }
    if *pm_amm.key != PM_AMM {
        return Err(MechaError::WrongAccount.into());
    }
    let (authority_key, authority_bump) = Pubkey::find_program_address(&[AUTHORITY_SEED], program_id);
    let (cover_key, cover_bump) = Pubkey::find_program_address(&[COVER_SEED, market.key.as_ref()], program_id);
    if *authority.key != authority_key || *cover.key != cover_key {
        return Err(MechaError::WrongAccount.into());
    }

    let mut at = 0;
    let market_id = u64::from_le_bytes(take::<8>(data, &mut at)?);
    let end_ts = i64::from_le_bytes(take::<8>(data, &mut at)?);
    let initial_price_bps = u16::from_le_bytes(take::<2>(data, &mut at)?);
    let name_len = u32::from_le_bytes(take::<4>(data, &mut at)?) as usize;
    let name = data.get(at..at + name_len).ok_or(MechaError::BadData)?;

    // The authority pays rent for the market's accounts inside pm-AMM, so the house keeps it topped up.
    let short = AUTHORITY_FLOAT.saturating_sub(authority.lamports());
    if short > 0 {
        invoke(
            &system_instruction::transfer(keeper.key, authority.key, short),
            &[keeper.clone(), authority.clone(), system_program.clone()],
        )?;
    }

    // The cover record, paid by the house.
    let rent = Rent::get()?;
    invoke_signed(
        &system_instruction::create_account(keeper.key, cover.key, rent.minimum_balance(COVER_LEN), COVER_LEN as u64, program_id),
        &[keeper.clone(), cover.clone(), system_program.clone()],
        &[&[COVER_SEED, market.key.as_ref(), &[cover_bump]]],
    )?;
    Cover { market: *market.key, end_ts, touched: false, touch_price_micro: 0, touch_ts: 0, resolved: false, bump: cover_bump }
        .write(&mut cover.try_borrow_mut_data()?);

    // pm-AMM's initialize_market, signed by the program's authority.
    let mut ix_data = Vec::with_capacity(8 + 8 + 8 + 4 + name.len() + 2);
    ix_data.extend_from_slice(&IX_INITIALIZE_MARKET);
    ix_data.extend_from_slice(&market_id.to_le_bytes());
    ix_data.extend_from_slice(&end_ts.to_le_bytes());
    ix_data.extend_from_slice(&(name.len() as u32).to_le_bytes());
    ix_data.extend_from_slice(name);
    ix_data.extend_from_slice(&initial_price_bps.to_le_bytes());
    let ix = Instruction {
        program_id: PM_AMM,
        accounts: vec![
            AccountMeta::new(*authority.key, true),
            AccountMeta::new(*market.key, false),
            AccountMeta::new_readonly(*collateral_mint.key, false),
            AccountMeta::new(*yes_mint.key, false),
            AccountMeta::new(*no_mint.key, false),
            AccountMeta::new(*vault.key, false),
            AccountMeta::new(*yes_metadata.key, false),
            AccountMeta::new(*no_metadata.key, false),
            AccountMeta::new_readonly(*token_metadata_program.key, false),
            AccountMeta::new_readonly(*system_program.key, false),
            AccountMeta::new_readonly(*token_program.key, false),
            AccountMeta::new_readonly(*rent_sysvar.key, false),
        ],
        data: ix_data,
    };
    invoke_signed(
        &ix,
        &[
            authority.clone(),
            market.clone(),
            collateral_mint.clone(),
            yes_mint.clone(),
            no_mint.clone(),
            vault.clone(),
            yes_metadata.clone(),
            no_metadata.clone(),
            token_metadata_program.clone(),
            system_program.clone(),
            token_program.clone(),
            rent_sysvar.clone(),
            pm_amm.clone(),
        ],
        &[&[AUTHORITY_SEED, &[authority_bump]]],
    )?;
    msg!("mecha cover {} ends {}", market.key, end_ts);
    Ok(())
}

/// data: price in micro-dollars u64, touch time i64 (unix seconds)
fn report_touch(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let it = &mut accounts.iter();
    let keeper = next_account_info(it)?;
    let cover_info = next_account_info(it)?;
    if *keeper.key != KEEPER || !keeper.is_signer {
        return Err(MechaError::NotKeeper.into());
    }
    if cover_info.owner != program_id {
        return Err(MechaError::WrongAccount.into());
    }
    let mut cover = Cover::read(&cover_info.try_borrow_data()?)?;
    let now = Clock::get()?.unix_timestamp;
    if now >= cover.end_ts {
        return Err(MechaError::Ended.into());
    }
    if cover.touched {
        return Err(MechaError::AlreadyTouched.into());
    }
    let mut at = 0;
    cover.touch_price_micro = u64::from_le_bytes(take::<8>(data, &mut at)?);
    cover.touch_ts = i64::from_le_bytes(take::<8>(data, &mut at)?);
    cover.touched = true;
    cover.write(&mut cover_info.try_borrow_mut_data()?);
    msg!("mecha touch {} price_micro {} at {}", cover.market, cover.touch_price_micro, cover.touch_ts);
    Ok(())
}

/// Anyone may call it once the market has ended.
fn resolve(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let it = &mut accounts.iter();
    let cover_info = next_account_info(it)?;
    let authority = next_account_info(it)?;
    let pm_amm = next_account_info(it)?;
    let market = next_account_info(it)?;
    if cover_info.owner != program_id || *pm_amm.key != PM_AMM {
        return Err(MechaError::WrongAccount.into());
    }
    let (authority_key, authority_bump) = Pubkey::find_program_address(&[AUTHORITY_SEED], program_id);
    let mut cover = Cover::read(&cover_info.try_borrow_data()?)?;
    if *authority.key != authority_key || *market.key != cover.market {
        return Err(MechaError::WrongAccount.into());
    }
    if Clock::get()?.unix_timestamp < cover.end_ts {
        return Err(MechaError::NotEnded.into());
    }
    if cover.resolved {
        return Err(MechaError::AlreadyResolved.into());
    }
    let side = if cover.touched { SIDE_YES } else { SIDE_NO };
    let mut ix_data = IX_RESOLVE_MARKET.to_vec();
    ix_data.push(side);
    invoke_signed(
        &Instruction {
            program_id: PM_AMM,
            accounts: vec![AccountMeta::new_readonly(*authority.key, true), AccountMeta::new(*market.key, false)],
            data: ix_data,
        },
        &[authority.clone(), market.clone(), pm_amm.clone()],
        &[&[AUTHORITY_SEED, &[authority_bump]]],
    )?;
    cover.resolved = true;
    cover.write(&mut cover_info.try_borrow_mut_data()?);
    msg!("mecha resolved {} {}", cover.market, if side == SIDE_YES { "YES" } else { "NO" });
    Ok(())
}
