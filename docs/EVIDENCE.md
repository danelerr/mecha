# Evidence on devnet

Every run below used test tokens (mUSDC) on Solana devnet. The house is
`GWjF59Yu3SeKAzoVFn5RUTtmsZqj1mY5TuUDa97BMrDq`. Each cover is its own pm-AMM market; the trader holds YES.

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
