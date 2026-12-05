# TailRisk — Long-tail cross-market screener

**Superteam Earn — “Long Tail: CoinGecko API Hackathon on Solana”, Trading & Financial Markets track.**
Build window 1–15 Dec 2026 · submit by 15 Dec 2026, 23:59 UTC · results 22 Dec 2026.

TailRisk helps traders screen, compare and risk-check long-tail assets: tokenized
stocks, ETFs and commodities, Solana DEX pools, and top coins — all from **live
CoinGecko API data**. There is no mock data, no fake prices and no hardcoded
responses anywhere in this project. If an API call fails, the app shows an honest
error or empty state instead of invented numbers.

## What it does

1. **Screener** — three tabs (Tokenized RWAs · Solana Pools · Top Coins) with
   text search, asset-type / min-liquidity / min-volume / 24h-change filters,
   and sorting on every numeric column. Click a row to open its detail.
2. **Detail panel** — live price, 24h change, volume, market cap / FDV,
   liquidity, plus a price chart drawn as inline SVG (no chart CDN) from real
   `market_chart` / OHLCV data, with 30 / 90 / 180-day ranges.
3. **Risk panel** — computed from the real historical prices, with the formulas
   shown: 30-day volatility (std. dev. of daily returns, annualised × √365),
   max drawdown over the selected period, FDV-to-market-cap note, holder
   concentration where the endpoint returns it (the pool endpoint does not, and
   the app says so), and a −10% shock on a hypothetical $1,000 position.
   Labelled informational, not advice.
4. **Backtester (paper only)** — SMA crossover or momentum strategy, selectable
   windows and period, $1,000 starting capital, computed client-side from the
   same real historical prices. Shows equity curve, total return, max drawdown,
   number of trades, and buy-and-hold for comparison. “Paper trading, past
   performance is not a predictor of future results.”
5. **Compare** — up to 3 assets, overlaid on one chart normalised (rebased) to 100.
6. **Header** — live SOL/BTC prices and 24h change, data timestamp, and
   “Data: CoinGecko API” attribution on every data view and in the footer.

## How to run

Requires Node.js 18+ (developed on Node 24). No dependencies, no `npm install`.

```bash
node server.js
# TailRisk listening on http://localhost:3000
```

Open http://localhost:3000.

| Env var | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port the server listens on |
| `COINGECKO_API_KEY` | _(none)_ | Optional CoinGecko API key. Without it the app uses the keyless public API for coins/RWA and GeckoTerminal for onchain pools. |
| `COINGECKO_PLAN` | `demo` | `demo` (key sent as `x-cg-demo-api-key` to `api.coingecko.com`) or `pro` (`x-cg-pro-api-key` to `pro-api.coingecko.com`) |

```bash
cp .env.example .env   # then fill in COINGECKO_API_KEY if you have one
```

Never commit a key: `.env` is git-ignored, and the key is never logged or
returned by the server.

## Architecture

- `server.js` — dependency-free Node server (built-in `http` + `fetch`).
  Serves the static frontend in `public/` and proxies CoinGecko under
  `/api/*`, with 60-second in-memory caching of successful responses
  (15 seconds for errors) to stay inside rate limits.
- `public/index.html`, `public/styles.css`, `public/app.js` — the frontend.
  Vanilla JS, inline-SVG charts, no external JS/CSS/CDN at all.

## CoinGecko endpoints used (all verified live, 5 Dec 2026)

| Endpoint | Used for |
|---|---|
| `GET /simple/price?ids=solana,bitcoin&vs_currencies=usd&include_24hr_change=true` | Header SOL/BTC prices |
| `GET /rwas/markets` | Tokenized RWA screener (price, market cap, 24h volume/change) |
| `GET /rwas/list` | Full tokenized-asset catalogue / asset types |
| `GET /rwas/{id}/market_chart?vs_currency=usd&days=30\|90\|180` | RWA price history — **requires a Basic plan or above**. Without a key the proxy returns an honest 402 and the UI explains why, instead of charting invented data. |
| `GET /onchain/networks/solana/trending_pools` | Trending Solana pools |
| `GET /onchain/networks/solana/new_pools` | Newest Solana pools |
| `GET /onchain/networks/solana/pools/{pool_address}` | Pool detail (reserves, locked liquidity, transactions) |
| `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/day` | Daily OHLCV for pool charts, risk and backtests |
| `GET /coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50` | Top-coins screener |
| `GET /coins/{id}/market_chart?vs_currency=usd&days=30\|90\|180` | Coin price history |
| `GET /search?query=` | Coin lookup by name/symbol |

### Endpoints that did NOT work keyless, and what was done instead

- **Onchain pool detail and OHLCV on CoinGecko** return `401 — Requests without
  API key are not allowed for this endpoint` with no key. The server therefore
  routes onchain calls to **GeckoTerminal** (`api.geckoterminal.com/api/v2`,
  same paths minus the `/onchain` prefix) when no key is configured; with a key
  it uses CoinGecko Onchain directly. GeckoTerminal serves the same pool data
  keyless, including `reserve_in_usd` and `locked_liquidity_percentage`.
- **`/rwas/{id}/market_chart`** returns `401 — exclusive to Basic plan or
  above subscribers`. It is only called when a key is configured; otherwise the
  app shows the RWA's live screener figures and an explicit “history unavailable
  without an API key” note. RWA risk/backtest panels need that history, so they
  explain the gap rather than fabricating it.
- **`/coins/top_gainers_losers`** is Pro-only (`401`) and is not used.
- **`/coins/{id}/market_chart` for an RWA id** (e.g. `nvidia`) returns `404 —
  coin not found`, because RWA ids are not coin ids. It is not used; RWA history
  goes through `/rwas/{id}/market_chart` only.
- The pool endpoint does not return holder counts/distribution, so the risk
  panel states that instead of showing a holder-concentration figure.

## What is new for this hackathon

Built from scratch on 5 Dec 2026 for this hackathon. New repo, new code, no
code copied from any other project. The only prior work it draws on is the
author's experience building market screeners — the implementation here is
original.

## Deployment notes

- Any host that runs Node works: `node server.js` with `PORT` set by the host
  (e.g. Render, Fly.io, Railway). No build step, no dependencies to install.
- For a static-only host, the frontend needs the `/api/*` proxy — it will not
  work as plain static files, because the browser must not hold the API key
  and the proxy is what provides caching and the GeckoTerminal fallback.
- Set `COINGECKO_API_KEY` (and `COINGECKO_PLAN=demo|pro`) in the host's
  environment to unlock the CoinGecko Onchain endpoints and RWA charts.

## License

MIT — see `LICENSE`.
