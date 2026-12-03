import type { Account } from '@wallet-ui/react-native-kit'
import {
  type Address,
  getBase58Decoder,
  getBase64Encoder,
  getTransactionDecoder,
  type Transaction,
  type TransactionSendingSigner,
} from '@solana/kit'

import type { SolanaClient } from '@/features/cluster/data-access/create-solana-client'

// Signs and sends a transaction the Mecha API built (serialized, base64) with the connected wallet over
// Mobile Wallet Adapter. The wallet shows it to the user; nothing is signed without their approval.
export async function signAndSendBase64({
  account,
  client,
  getTransactionSigner,
  transaction,
}: {
  account: Account
  client: SolanaClient
  getTransactionSigner: (address: Address, minContextSlot: bigint) => TransactionSendingSigner
  transaction: string
}): Promise<string> {
  const {
    context: { slot: minContextSlot },
  } = await client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const signer = getTransactionSigner(account.address, minContextSlot)
  const decoded = getTransactionDecoder().decode(getBase64Encoder().encode(transaction)) as Transaction
  const [signatureBytes] = await signer.signAndSendTransactions([
    decoded as Parameters<typeof signer.signAndSendTransactions>[0][number],
  ])
  if (!signatureBytes) {
    throw new Error('The wallet returned no signature.')
  }
  return getBase58Decoder().decode(signatureBytes)
}
