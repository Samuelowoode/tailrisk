# TailRisk — submission checklist

Track: **Trading & Financial Markets** — Long Tail: CoinGecko API Hackathon
on Solana (Superteam Earn). Submit by **15 Dec 2026, 23:59 UTC** (the safe
deadline — the track pages also show 16 Dec 11:59 PM UTC). Results 22 Dec.

## 1. Claim the Analyst API key — by 12 Dec
- [ ] Fill in the claim form: https://tally.so/r/4arjxO
- [ ] Fields: email (key is emailed here), name, X handle (optional),
      **Superteam Earn profile link (required)**, GitHub profile (optional),
      country of residence (required).
- [ ] When the key arrives, set it as `COINGECKO_API_KEY` (and
      `COINGECKO_PLAN=pro` — Analyst is a paid-plan key, it uses the Pro API)
      in `.env` locally and in the host's environment
      variables, then redeploy. This unlocks RWA price history and the
      CoinGecko Onchain endpoints.
- [ ] Never put the key in the repo or show it in the video.

## 2. Deploy to a live link
- [ ] Follow `DEPLOY.md` (Render free tier is the documented route).
- [ ] Verify the live URL: homepage loads, all three tabs fill, a pool and
      a coin detail chart load, `/api/health` returns `{"ok":true}`.

## 3. Publish the repo (public)
- [ ] `git init`, commit, push to a **public** GitHub repo.
- [ ] README must state: setup instructions, the CoinGecko endpoints used,
      and what is new for this hackathon (already in `README.md` — check it
      still matches the code after any last changes).
- [ ] Confirm no API key, `.env`, or mock data is in the repo.

## 4. Record the demo video (under 3 minutes)
- [ ] Follow `DEMO_VIDEO_SCRIPT.md` (~2:30). Record the deployed link.
- [ ] The video must show how the product works **and where the data comes
      from**.

## 5. Submit on Superteam Earn
- [ ] Open the track listing and click **Submit Now**:
      https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data
- [ ] Submit: (1) live product link, (2) public repo link, (3) video demo,
      (4) short written description. Demo, repo and video must all cover
      the same project.
- [ ] Prizes for this track: 1st $3,000 USDC + 1-year Lite plan, 2nd $2,000
      USDC + Lite, 3rd $1,250 USDC + Lite, 4th/5th a 1-year Analyst plan
      only (no cash). Prizes are per team, USDC paid on Solana within 30
      days of the announcement — **reply within 7 days** to Superteam's
      payment-details request or the prize is forfeited.

## Disqualifiers to double-check before submitting
- [ ] Built on Solana, uses the CoinGecko API, open source, live and
      deployed — yes.
- [ ] No mock data, fake prices or hardcoded responses — the app shows an
      honest error state instead.
- [ ] New work built from 1 Dec onwards, README says what is new — yes.
