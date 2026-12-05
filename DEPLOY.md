# Deploying TailRisk

TailRisk is a dependency-free Node app — no build step, no `npm install`.
Any host that runs Node works. Render's free tier is the simplest route
because it sets `PORT` for you and lets you store the API key as a secret.

## Option A — Render (recommended)

1. Push this repo to a **public** GitHub repository (the hackathon requires
   a public repo anyway — see `SUBMISSION_CHECKLIST.md`).
2. At [dashboard.render.com](https://dashboard.render.com) → **New +** →
   **Web Service** → connect the GitHub repo.
3. Settings:
   - **Runtime:** Node
   - **Build Command:** leave blank (there is nothing to build)
   - **Start Command:** `node server.js`
   - **Instance Type:** Free
   - The `render.yaml` in this repo pre-fills all of this — choose
     **"Use render.yaml"** if Render offers it.
4. Under **Environment**, add (optional but recommended once you have it):
   - `COINGECKO_API_KEY` — your CoinGecko key, marked secret. See
     `SUBMISSION_CHECKLIST.md` for how to claim the free Analyst key by
     12 Dec. Without it the app still works keyless (GeckoTerminal for
     onchain pools), but RWA price history stays unavailable.
   - `COINGECKO_PLAN` — `demo` (default) or `pro`, matching the key.
5. **Deploy.** When it is live, open the URL and check:
   - The homepage loads and the three screener tabs fill with live data.
   - `<your-url>/api/health` returns `{"ok":true,...}`.
   - Click a Solana pool and a coin — the detail chart and risk panel load.
   - If you set a key, open a tokenized RWA (e.g. Gold) — its chart should
     now load instead of the "history unavailable" note.

## Free-tier notes (judges will hit these too)

- A free Render instance spins down after inactivity. The **first load can
  take 30–60 seconds** while it wakes up. Warm it up before recording the
  demo video, and mention it in the video description if the link feels slow
  on first open.
- The server caches successful CoinGecko responses for 60 seconds, so a
  burst of judge clicks will not burn through the Demo plan's rate limit.

## Option B — Railway / Fly.io

Same idea: a Node service running `node server.js`, with `PORT` supplied by
the host and `COINGECKO_API_KEY` / `COINGECKO_PLAN` as environment
variables. No build step is needed on any of them.

## What will NOT work

A static-only host (GitHub Pages, Netlify static, Vercel static) — the
frontend needs the `/api/*` proxy in `server.js` for caching, the
GeckoTerminal fallback, and to keep the API key off the browser. Do not
deploy the `public/` folder on its own.
