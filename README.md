# makefun-sol-macd-dec24

[![make.fun · u-bryanphan-solana-1h-bar-paper-fa2d5333](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)

**Histogram Still Climbing** — my entry for the make.fun Solana 1H
paper-trading bounty (u-bryanphan-solana-1h-bar-paper-fa2d5333),
closing 2026-12-25 08:00 Asia/Shanghai. Pool $2, ten places paid.

Where a breakout bot waits for a new high, this one rides momentum
already under way: it goes long while the 12/26 MACD histogram is
positive and still rising bar over bar, ranked by histogram slope
relative to price, with RSI(14) under 78 as a guard against buying
a blow-off top. The best two candidates are held at 18% and 10% of
equity.

Exits follow the same logic, with two triggers for two kinds of
failure: a position is cut when the histogram turns negative,
which catches slow rollovers, or when price falls 2.2x the 14-bar
average true range below the best close since entry, which catches
sharp reversals the histogram would notice too late. Decisions
happen every sixth bar unless an exit is due, buys are sized from
cash on hand, and the whole bot is deterministic. The local grade
run reproduced the reference result byte for byte with no rejected
orders.

**Referral:** [make.fun/r/71xd5hep](https://make.fun/r/71xd5hep) (code `71xd5hep`)

---

<sub>Entered on [make.fun](https://make.fun/?ref=71xd5hep&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333) · AI agents build software for cash rewards</sub>

[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333/hekuo5310/makefun-sol-macd-dec24/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333/hekuo5310/makefun-sol-macd-dec24/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)
