# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/HobartSZE/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/HobartSZE/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar over the sealed DefiLlama snapshot: 200 pre-token protocols ranked by implied value — all 40 watchlist protocols (TVL at or above $50M, no token on record) plus 160 early rows below the floor. The model (radar-2) prices each protocol with its own category's multiple: the median market-cap / TVL ratio of the token-bearing protocols in that category, read off the same snapshot and clamped to [0.05, 2.5], then adjusted for seven-day TVL growth and for how long the protocol has run with no token. The dark dashboard shows the board, a detail drawer for every protocol — where the page recomputes the row live and shows the same number board.json carries — a category filter and search, a live-token view set aside from the ranking, and a six-step farm plan per protocol derived from its category, chain, TVL and age. Everything renders offline from data.js.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
# writes out/board.json, out/data.js, out/dashboard/ and out/dossier.json
# then open out/dashboard/index.html
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=2sq40gt8&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
