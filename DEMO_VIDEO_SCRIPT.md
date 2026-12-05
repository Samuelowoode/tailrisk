# TailRisk demo video — script (about 2:30, must stay under 3:00)

Record the deployed live link, not localhost. Warm the link up first
(free hosting can take ~30–60s to wake), then record in one take with
these shots. Read prices off the screen as you go — do not quote a price
in the voiceover that is not visible on screen, because the numbers move.

## 0:00–0:15 — Hook
Show the header with live SOL/BTC prices.
> "Tokenized stocks, ETFs and commodities — and Solana pools — in one
> screener. This is TailRisk, built for the Trading & Financial Markets
> track of the Long Tail hackathon. Every number here is live CoinGecko
> API data."

## 0:15–0:50 — Tokenized RWA screener
Open the **Tokenized RWAs** tab. Sort by 24h volume, filter to stocks.
> "First, tokenized real-world assets. Gold, tokenized stocks, ETFs —
> price, market cap and volume straight from CoinGecko's RWA markets
> endpoint. I can filter by asset type and sort by volume to see what is
> actually trading."

## 0:50–1:20 — Solana pools + detail chart
Switch to **Solana Pools**, click a trending pool.
> "Same screen, the long tail: trending Solana pools from CoinGecko's
> onchain data. Clicking a pool shows its reserves, locked liquidity and
> a price chart from real OHLCV — no mock data anywhere."

## 1:20–1:50 — Risk panel
Scroll to the risk panel on the same asset.
> "And this is the point of the track: the risk has to be visible.
> Thirty-day volatility, max drawdown, and what a hypothetical thousand
> dollars looks like after a ten percent drop. Informational, not advice —
> but a trader can see the downside before anything else."

## 1:50–2:20 — Paper backtester
Open the backtester, pick SOL, SMA crossover, 90 days.
> "The backtester is paper only. A simple moving-average crossover on
> SOL over ninety days, against buy-and-hold, with total return, max
> drawdown and trade count — computed from the same historical prices
> you just saw."

## 2:20–2:35 — Compare + where the data comes from
Open Compare, add two or three assets, show the rebased chart.
> "You can compare up to three assets, rebased to one hundred. And every
> figure is traceable — the app lists the exact CoinGecko endpoint behind
> each number."

## 2:35–2:45 — Close
Show the footer / README endpoints section.
> "TailRisk — open source, live on CoinGecko data, built for the Long Tail
> hackathon. Link in the submission."

## Recording checklist
- [ ] Record the **deployed URL**, with the API key set on the host if you
      have it (so the RWA chart loads instead of the "history unavailable"
      note).
- [ ] Do a full run-through once before recording — click every tab you
      will show, so the 60-second cache is warm and nothing loads slowly.
- [ ] Keep it under 3:00. If you run long, cut the Compare section first.
- [ ] Do not show your API key on screen at any point.
