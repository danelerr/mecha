# Evidence on devnet

Every run below used test tokens (mUSDC) on Solana devnet. The house is
`GWjF59Yu3SeKAzoVFn5RUTtmsZqj1mY5TuUDa97BMrDq`. Each cover is its own pm-AMM market; the trader holds YES.
The same runs, as data with what each transaction proves: [`evidence.json`](evidence.json). Every signature in it was
checked against devnet on 6 December 2026 (32 of 32 found, with the expected success or failure).

## 6 December 2026, from the app on a Samsung S23, signed with Solflare

The Android app on a physical phone, with Solflare (`FLaVrJD8pxcdgdbuEPVz3outsGfE51AqpLe6zMmroAK`) through Mobile
Wallet Adapter, replaying the 3 December wick. Market `5fPoeUWnnHQsAcjqBv3ymdxky6QYifw5RxAu9NooQsbT`.

- [Buy](https://explorer.solana.com/tx/2wXXsdRQg9SNuUt2ngnTyDbhng15uP7E7PTBzKnXVBEQ4abKHkEVXGL2CebxPWLgkNGU9uXwyLh1AFu49b8672bJ?cluster=devnet)
  of 20 mUSDC of cover for 0.2729 mUSDC, approved in Solflare.
- [House stops selling](https://explorer.solana.com/tx/5taWtHYbd9sRnGwjHwYjEstihr4AvDsUnma6dQvfqCEtJe7VwSmJxbCxWe1Buu8Fc7w58LdM3Tm5oLs98SgakLii?cluster=devnet).
- [Touch, on chain](https://explorer.solana.com/tx/2oTMC71kuRSruQ6seYq2vof1GipnPPYrqD32RPqp7eeP41jbiXq7vXDq5ZvZ2UonXnUcvPEHvjo3LwG9PKPDWUS9?cluster=devnet) at 62.35.
- [Resolution YES](https://explorer.solana.com/tx/3qZ7f7GwC431RHApptqC65YNsie2eJ8TmnHHYB2S3cgUysKvCw1j3hhsfUncsnCvifRvP8qC3ZNwZjCsH7fk8P9K?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/24rbxcUfrKD3pbrCWZTw6yKAV47PZUkgw7CwLCWcR5aYMTFPqK8tjUNk43eCy9YqVGv2MrYD8AakpwHHiNyrrQFd?cluster=devnet),
  approved in Solflare: 20.30 mUSDC received.

## 5 December 2026, the judges' page on Render: a full run with no wallet

[mecha-api-hlg0.onrender.com/try](https://mecha-api-hlg0.onrender.com/try), market
`BJVjz9WrFJ7WZ4XfsQfp6rZ9mgu7M7GePUmKkCSmHrp5`, bought by the server's test wallet
`G4VchavCBHYVRnBSpxxvXB9LwtLnzwyY7Ef15piyKaFY` and claimed by the keeper.

- [Buy](https://explorer.solana.com/tx/4haDFQJiNXEpebYkQKVPttvUQRZptJYgfW23rmkuoZDz6jmvtZ3C4Lup5U3hJgTfLkvMDCvLoRFWBJ3xqpVFXK43?cluster=devnet).
- [House stops selling](https://explorer.solana.com/tx/4x4Us8YcEqndCkYJLoJBJjoRn8nZxPXD4eU7XY3cY5F1JM2BFAvpMy6Uygf69oEURyitmFDM4hgXBbNhPNGoc6iH?cluster=devnet) at 63.36.
- [Touch, on chain](https://explorer.solana.com/tx/4eG17HQiT84LReZTy4FHxNM39vh1zpM6bLBsPvbrMnzt1G8BGeWVynqmdD69X4hWxBzPFGgantHfvpEayDWmqhY1?cluster=devnet) at 62.35.
- [Resolution YES](https://explorer.solana.com/tx/5Aw1LWcXFVDMCUWTgdY6BS6AmRYJbg1r5jAzszt69isdEQYidRVtrxPxHFh62JrfWnSTZMwEEWgfcG3wiWc1t134?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/Apey25qq7bo7K9ETv1LWcZrbcCe4UCAFu8ihicoUvDTKVZ8hYsEwQMavteRziPxo3SduVSmqhdxvDYoohERqM1J?cluster=devnet).

## 5 December 2026, four attempts to cheat, answered on chain

`backend/scripts/try-to-cheat.ts`, market `2J52U61B2EshmdDGuQmNrWPBiE5C5xes4XAdLUTQfo1D` (seeded at 1% with
50 mUSDC by the house), trader `2XJqCPUnWBQhrSgkjm5X5gh6v958ewBWwaKWBqGVpZQW`. Each attempt was sent with the
preflight simulation off, so the program's answer is on chain. Full output in `backend/results/attacks-2026-12-05.json`.

- [The trader buys cover](https://explorer.solana.com/tx/2KrhgHoyV8DsxH9B5iG3ttYuvSx6WvnbbsQNfPfuxceExiVKuaxN4vfpeVvgd5PCU58pHafiQmLor1ZnBjmvkAyC?cluster=devnet): allowed.
- [The house resolves before the end](https://explorer.solana.com/tx/5y5C6bg7AfPxEz8xZraxne1MdieXg6oDoR8JQM3KuHtA8k3wgArS7vs9btukkN5n1wXXDMFwqnUsiqTrxxaG7HcX?cluster=devnet):
  rejected, `MarketNotExpired` (6003).
- [The trader, not the creator, resolves it](https://explorer.solana.com/tx/2T35VsMGbzYxYpyGRg2i8Goo73f5cGtcFwm1WE9dsCEtXBPEDjS3DUKL4ofCejnKNqMYgrxxVdnBbLxjkQKnsp6j?cluster=devnet):
  rejected, `Unauthorized` (6008).
- [The house pulls all its liquidity](https://explorer.solana.com/tx/4zGJRd4dQ85M4y4mogU4qTtErKjgQeyoPEjyDnWQsH8evxsv5c2NYcWPUps3UnQ2ns6KsphPk9WtfxWRg94s7nKq?cluster=devnet): allowed.
- [The trader buys more cover after that](https://explorer.solana.com/tx/4W8Sb5SREmM27WpN1FPrmhG2dR7mWHZ7ZZxgwNoWGr42PJTuYsa3c8Pke892HCk2g3UsYXTBXPFepCo7wGdQUGm6?cluster=devnet):
  rejected, `InsufficientLiquidity` (6004).
- [The house resolves NO after the end](https://explorer.solana.com/tx/2uXTJFGCvXRiByKeTsJHadt9avtSCjjeWgR1Trk7uJPYgp2Qs1bFpnzwDmeBFUDUvqhVvLMeGipaZc7VD3BrYoq1?cluster=devnet): allowed.
- [The trader claims on the losing cover](https://explorer.solana.com/tx/YRjXjnYjy3aQ8kX1auePtVSwugPoeyPb1s2hdVyHjyYEeLDcMpX7gUkLbiu7xe7zCLCAcbYAJT92E2p8WsbBPdR?cluster=devnet):
  the program does not refuse it; its log reads "Settled: 0 USDC paid, 6477560 losing burned". The trader's mUSDC
  balance is the same before and after.

## 5 December 2026, test keypair: the touch published on chain

`backend/scripts/e2e-replay.ts`, trader `2XJqCPUnWBQhrSgkjm5X5gh6v958ewBWwaKWBqGVpZQW`, market
`D2SZa5LKUfhupAa3SiYMPgQi3WACFFEULxogcExth3r7`, level 62.524. The first run after the keeper started publishing
each touch as a memo, and after the replay was priced on the year before 3 December.

- [Buy](https://explorer.solana.com/tx/ibndL72eDYzz1UpJu4eTFZBYzkY4zLDV9vHktmWT6iqbMPW3bKr6T5KB29mGgQwnUSLXbFWBjW44W73JkKY1Ai7?cluster=devnet)
  for 0.2766 mUSDC.
- [House stops selling](https://explorer.solana.com/tx/2Huhq3MwnFCdEgQnk8qff59iLdVgTkYF43JjrhqAX21K5di1qN6uRv8tdH2y4a3L86mfgAMeYW6xo4fahuHAabxQ?cluster=devnet)
  at 63.36: it pulls all its liquidity from the market.
- [Touch, on chain](https://explorer.solana.com/tx/4rsZfQcLZ7mAvsgMyr93sjFWNGa4wNxJa8qgskyv97TbTLmonZF5G3qbmbtTbkPRmhgURsmRN8Zd225jJv8nBa54?cluster=devnet):
  the memo reads `mecha touch market=D2SZa5…h3r7 price=62.35 level=62.524 at=2026-12-05T17:50:17.016Z
  source=replay: Binance SOLUSDT 1m candles, 2026-12-03T12:10:00.000Z`. It landed 5 seconds after the keeper saw
  the touch, minutes before the market could be resolved.
- [Resolution YES](https://explorer.solana.com/tx/4gUsvHpDJgHY6PQ6ecXeuRZujhf7mn1pSsfjJfAwYH1kCSPEWbt7k5vrTvgLiD5mTbDx72mNy6Hcqz1266hTnGiw?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/3kL5i3hnTTp2umK3D4XczGuhG6RjBLc97uvyUxc2U6yWvgHaBUbFvrbTzQLASzCrR2K6i7zNUjRdM2VMizTT1s6x?cluster=devnet):
  20.38 mUSDC received, 20.10 net of the premium, although the house had pulled its liquidity before the touch.
- [House redeems its side](https://explorer.solana.com/tx/5Zugx8PKzjQqLBGQg9Vt3Ea4AiNh3HVTJr6zXB7vFigFQoBV6qXW5hBjdT7sx95GcDc6DUK3SD27yPfU51YfrMyT?cluster=devnet).

## 4 December 2026, from the app: touch and payout

Android emulator with Solana Mobile's fakewallet (`F68fVQXdZa1tiL5ceLDBoP2b7ysvhYmYVS4spDTPbRLt`), replaying the
3 December wick, 20 mUSDC of cover. The buy was approved two seconds after the wallet opened, the case that used to
fail with "Blockhash not found".

Market `ANsgcXxhxNM2YD7BZuJrUPVJTqmG2ucRNVQAPtXFg1y8`, level 62.52.

- [Buy](https://explorer.solana.com/tx/5heEuaMRLhukXiz6ffuxKx2ZUxksFknyhSpDJFSdps5Kk3HUkcxetiyQXwrGBakU7VScUhkpNx1jkgv4k58Mw6tv?cluster=devnet)
  for 0.6648 mUSDC, signed in the wallet from the app.
- [House stops selling](https://explorer.solana.com/tx/62pTAh1NCgE4EXNo1a4TvAoyMC1R4gAfGiAMzc7PX5JKXgtEF9cWmVZRwrguAnpLpge2t3FgwET2rG85jfKgcU7w?cluster=devnet)
  at 63.36.
- **Touch** recorded at 62.35, from the 12:10 UTC candle.
- [Resolution YES](https://explorer.solana.com/tx/nKygbSNdhnba8wTiXU6i66nd2GKJqmDeojnUGHQPKn9Nzr22H4XDaF6iw5Kda1j59WxDQiP945uvLLRuxJNGchB?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/eCK3QcqE9jD45jcuaTWrjZ8L5fThpekmeNtqyMXSeUVUU9TGzeKnCkgKkuhonspMQp7sofA7Hu8RAevjXUdFPKH?cluster=devnet)
  from the app: 20.217339 mUSDC received, 19.55 mUSDC net of the premium.
- [House redeems its side](https://explorer.solana.com/tx/5orRF5nrzaUGKFdVehzpZ7JHmFhw4KX9mkYFwCykLU61hv7S6PL49WpXwE6Di6wtfeRBF1yJ4VU442gfgq8bWnEy?cluster=devnet).

## 4 December 2026, test keypair: touch at the true low

`backend/scripts/e2e-replay.ts`, trader `2XJqCPUnWBQhrSgkjm5X5gh6v958ewBWwaKWBqGVpZQW`, market
`8VMcmJkFfdoZNupR7iwDUtYmcpsQvDxqWLtAQmcG2meu`, level 62.524. The first run after the keeper reads the lowest
candle played between two checks.

- [Buy](https://explorer.solana.com/tx/39qYpuUGLUqorNRcQ6yuYpGQX56FKYPwVPBdGHNq69cfBwcCAf92g7TUmW7sxYcWYwMevV6VSX7gCuAXHUUHVVqx?cluster=devnet)
  for 0.6656 mUSDC.
- [House stops selling](https://explorer.solana.com/tx/24vZXQmWKr1oKNkgLLLR7GBkx1eSCUzwQCV9UQwf5DcJZg9ghUyGHPMbKrGE7Hk2fJ2yESGVzHrKwD54ZS3KcQpB?cluster=devnet)
  at 63.36.
- **Touch** recorded at 62.35, from the 12:10 UTC candle (the true low of the day).
- [Resolution YES](https://explorer.solana.com/tx/2c2v8TcvcdKEeYDRjRKnhiKHcNjfz2XxtCw3Mc68xnvQbZTmcvKkB44yzfCA57P2Aw4JQQ56tGq5Fh7wi8SVqKLD?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/GWcDxBm15QyK7g6jvKMLvqmLhFUE9SaMaQfFc2WkVsAvuQNgrs9CYDrGoao59Wy8n7serXgDDixYmXqi25Y9r8W?cluster=devnet):
  the trader ended 19.63 mUSDC up (20.30 paid out, minus the premium).

## 4 December 2026, test keypair: no touch, live

`backend/scripts/e2e-live-no-touch.ts`, market `F5vsoM5UvZ2VCsLY3CLDEWofz5ok3Vr9V789QvPbcudM`. A live cover for one
hour, with the level 15% under the SOL mark from Phoenix (64.67 → level 54.97).

- [Buy](https://explorer.solana.com/tx/2s4aSmEossLHMowzLCwLugqNDKLsp8aydpqaxxrfgeaEycaSuQVNohMAQq4AjnyjYDPsS5webNE9y4eLdUBrZqKY?cluster=devnet)
  for 0.0741 mUSDC: a level this far away is cheap.
- The lowest mark the keeper saw in the hour was 64.07, nowhere near the level.
- [House withdraws its liquidity before the close](https://explorer.solana.com/tx/LacFBgJ4v16BYfx9MnnpWG4jjXn2BfTLkLXW6DJJVAxgZLdu9fRTfAdSp5mFNNpuvqDpsfFmTj7mzDYFPKpU1YV?cluster=devnet)
  at 64.61.
- [Resolution NO](https://explorer.solana.com/tx/34jgB5BWFTtc4kRqB4fVe2mypRKbiBzescSGSptTSFGVPRLcBQni8Mh3QuKArnnQY4smk7xna4ks1EMqLXwkQASK?cluster=devnet)
  after expiry. The trader's YES is worth nothing; the cover cost them the premium.
- [House redeems its side](https://explorer.solana.com/tx/2x6zpZozZWitvZFkstdraYKafVHCgcM7eQB7SA3efLKZonSdUda7ki8HdfUveFByojrtFYCmU4W4svbRhbyhfotD?cluster=devnet)
  and keeps the premium.

## 4 December 2026, test keypair: first cycle after the pricing fix

Market `4Ngd2EjbW3c5GqSK6NE71DLwUj35XkCGfv4gPgwy8cSy`. Buys had been failing with `SlippageExceeded`; this was the
first one after the API started modelling the pool's accrual.

- [Buy](https://explorer.solana.com/tx/3MqyA9uzWmKzNtmqDthzTeiEcG6nQhe34TpMRpKXJDy96b8QELve8FC3ry7Nzc8rYasyUpiB69h1NoteNocdx4ub?cluster=devnet)
  for 0.6653 mUSDC.
- [House stops selling](https://explorer.solana.com/tx/Tx4m5cojYF2mmfw6S5xHXeQ3nj4skkpS9RZeUSbfeXikEZppYw6FXyqpRtHPHQP72gK5w13sULBY9eYMBNVnY6U?cluster=devnet).
- Touch recorded at 62.50, from the 12:15 candle. The keeper sampled the price at each check and missed the 12:10
  low of 62.35; that is what the run above fixed.
- [Resolution YES](https://explorer.solana.com/tx/5whfyvtEKmM9FdcHCw4vm7Xk1WmE2W1Ljamys6KUeXhHxx5v768SE5Y4dLe2zTFaXHyvz8YC35w3oinNMFACmAA3?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/5AsToPmXYThWPo7SDi56AvMjw99gX5L9Wotc1n5rvfBA1xsGb5dzBLhqS6P3kCo4TktzRLoaTWgYmSQRzLWQsLSM?cluster=devnet):
  20.294592 mUSDC received.
- [House redeems its side](https://explorer.solana.com/tx/4zESdtmSLWuEHk5d95g56GmkGqT8PiKNNoGkWLfkWnhDDFT9qxn3qE7mCdoYZeJR4FvaXY76LCHzLtjw4w8Kn2wg?cluster=devnet).

## 3 December 2026, from the app: the first full cycle

Android emulator with fakewallet, replaying the 3 December wick.

- [Buy](https://explorer.solana.com/tx/4Y2wzyw91Hdn9YcR4eTpSGqdELZFRh5FFbGi6zYfKAYtjVckA7nbZXZvQ1upTbQkLrVJy9faXxGNBXirrrm63bX?cluster=devnet)
  of 20 mUSDC of cover for 0.59 mUSDC.
- [House stops selling](https://explorer.solana.com/tx/5jvDJAPcacUXRNywfQzNK9sTv5wUWaMQxVjuJS5xir9XRNam45WZ3vPTeRciY1fcTgxqRQDKcgC3B7pBB16VXfKA?cluster=devnet).
- Touch recorded at 62.35, from the 12:10 UTC candle.
- [Resolution YES](https://explorer.solana.com/tx/kTum2FjGmHq27ZFkhfu5WqQcA6K5iYiTHkckQMdbZ1k6xhnn4TrLqAYJVm6vPbdps3Ub9vUxrm3rY4UJKqDhv7x?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/3NijAQCL9JueUxnn5k9Zi84QJDDC2PcMPPf75t8t5r7TXaB3gWT4SN9F2f4uakmevo3LMw5ukvPBb7H7tP688WZL?cluster=devnet),
  signed in the wallet from the app.

The gate checks of 2–3 December are in [`GATE-2026-12-03.md`](GATE-2026-12-03.md).
