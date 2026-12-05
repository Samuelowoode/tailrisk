// TailRisk — Long-tail cross-market screener
// Dependency-free Node server (built-in http + fetch only).
// Serves the static frontend in public/ and proxies CoinGecko API calls
// under /api/* with 60-second in-memory caching.
//
// Env:
//   PORT                (default 3000)
//   COINGECKO_API_KEY   (optional) Demo key -> api.coingecko.com with
//                       x-cg-demo-api-key; Pro key -> pro-api.coingecko.com
//                       with x-cg-pro-api-key. Set COINGECKO_PLAN=pro for
//                       a Pro key, otherwise "demo" is assumed.
//   COINGECKO_PLAN      demo | pro (default demo)
//
// With NO key:
//   - Coins / RWA / simple price / search go to the keyless public
//     CoinGecko API (api.coingecko.com/api/v3).
//   - Onchain pool endpoints go to GeckoTerminal
//     (api.geckoterminal.com/api/v2, same paths minus the /onchain prefix),
//     because CoinGecko's onchain pool detail / OHLCV endpoints return
//     401 without an API key. GeckoTerminal serves the same data keyless.
//   - /rwas/{id}/market_chart needs a Basic+ plan, so without a key the
//     proxy returns a 402-style honest error instead of invented data.
//
// Never log or return the API key.

'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT || 3000);
const API_KEY = (process.env.COINGECKO_API_KEY || '').trim();
const PLAN = (process.env.COINGECKO_PLAN || 'demo').trim().toLowerCase();

const CG_BASE = PLAN === 'pro'
  ? 'https://pro-api.coingecko.com/api/v3'
  : 'https://api.coingecko.com/api/v3';
const GT_BASE = 'https://api.geckoterminal.com/api/v2';

const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// ---------------------------------------------------------------- cache
// 60s for successful upstream responses, 15s for errors (so a 401/429
// does not get hammered, and recovery is quick).
const cache = new Map(); // key -> { expires, status, body, contentType }
function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expires) { cache.delete(key); return null; }
  return hit;
}
function cacheSet(key, status, body, contentType) {
  const ttl = status >= 200 && status < 300 ? 60_000 : 15_000;
  cache.set(key, { expires: Date.now() + ttl, status, body, contentType });
}

// ---------------------------------------------------------------- upstream
async function upstream(url, { headers = {} } = {}) {
  const cached = cacheGet(url);
  if (cached) return { ...cached, fromCache: true };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', ...headers },
    });
    const body = await res.text();
    const contentType = res.headers.get('content-type') || 'application/json';
    cacheSet(url, res.status, body, contentType);
    return { status: res.status, body, contentType, fromCache: false };
  } catch (err) {
    const body = JSON.stringify({
      error: 'upstream_unreachable',
      message: `Could not reach upstream API: ${err.name === 'AbortError' ? 'request timed out' : err.message}`,
    });
    return { status: 502, body, contentType: 'application/json; charset=utf-8', fromCache: false };
  } finally {
    clearTimeout(timer);
  }
}

function cgHeaders() {
  if (!API_KEY) return {};
  return PLAN === 'pro'
    ? { 'x-cg-pro-api-key': API_KEY }
    : { 'x-cg-demo-api-key': API_KEY };
}

// ---------------------------------------------------------------- routing
// Each /api/* route maps to one verified CoinGecko (or GeckoTerminal)
// endpoint. Query params are allow-listed per route.
const ROUTES = [
  // GET /api/simple-price
  { match: /^\/api\/simple-price$/, upstream: () =>
      `${CG_BASE}/simple/price?ids=solana,bitcoin&vs_currencies=usd&include_24hr_change=true` },
  // GET /api/rwas/markets?per_page=&page=
  { match: /^\/api\/rwas\/markets$/, upstream: (q) => {
      const perPage = clampInt(q.get('per_page'), 100, 1, 250);
      const page = clampInt(q.get('page'), 1, 1, 100);
      return `${CG_BASE}/rwas/markets?per_page=${perPage}&page=${page}`;
    } },
  // GET /api/rwas/list
  { match: /^\/api\/rwas\/list$/, upstream: () => `${CG_BASE}/rwas/list` },
  // GET /api/rwas/:id/market_chart?days=30|90|180  (Basic+ only)
  { match: /^\/api\/rwas\/([^/]+)\/market_chart$/, upstream: (q, m) => {
      if (!API_KEY) return null; // handled below as an honest 402
      const days = clampInt(q.get('days'), 30, 1, 365);
      return `${CG_BASE}/rwas/${encodeURIComponent(m[1])}/market_chart?vs_currency=usd&days=${days}`;
    },
    noKey: () => ({
      status: 402,
      body: JSON.stringify({
        error: 'requires_api_key',
        message: 'RWA historical charts (/rwas/{id}/market_chart) require a CoinGecko Basic plan or above. Set COINGECKO_API_KEY to enable this chart.',
        endpoint: '/rwas/{id}/market_chart',
      }),
      contentType: 'application/json; charset=utf-8',
    }) },
  // GET /api/coins/markets?per_page=&page=
  { match: /^\/api\/coins\/markets$/, upstream: (q) => {
      const perPage = clampInt(q.get('per_page'), 50, 1, 250);
      const page = clampInt(q.get('page'), 1, 1, 100);
      return `${CG_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${perPage}&page=${page}&sparkline=false`;
    } },
  // GET /api/coins/:id/market_chart?days=30|90|180
  { match: /^\/api\/coins\/([^/]+)\/market_chart$/, upstream: (q, m) => {
      const days = clampInt(q.get('days'), 30, 1, 365);
      return `${CG_BASE}/coins/${encodeURIComponent(m[1])}/market_chart?vs_currency=usd&days=${days}`;
    } },
  // GET /api/search?query=
  { match: /^\/api\/search$/, upstream: (q) => {
      const query = (q.get('query') || '').trim().slice(0, 100);
      return `${CG_BASE}/search?query=${encodeURIComponent(query)}`;
    } },
  // GET /api/onchain/trending_pools | /api/onchain/new_pools
  { match: /^\/api\/onchain\/(trending_pools|new_pools)$/, upstream: (_q, m) => {
      if (API_KEY) return `${CG_BASE}/onchain/networks/solana/${m[1]}`;
      return `${GT_BASE}/networks/solana/${m[1]}`;
    } },
  // GET /api/onchain/pools/:address
  { match: /^\/api\/onchain\/pools\/([^/]+)$/, upstream: (_q, m) => {
      const addr = encodeURIComponent(m[1]);
      if (API_KEY) return `${CG_BASE}/onchain/networks/solana/pools/${addr}`;
      return `${GT_BASE}/networks/solana/pools/${addr}`;
    } },
  // GET /api/onchain/pools/:address/ohlcv?timeframe=day&aggregate=1&limit=30
  { match: /^\/api\/onchain\/pools\/([^/]+)\/ohlcv$/, upstream: (q, m) => {
      const addr = encodeURIComponent(m[1]);
      const timeframe = ['day', 'hour', 'minute'].includes(q.get('timeframe')) ? q.get('timeframe') : 'day';
      const aggregate = clampInt(q.get('aggregate'), 1, 1, 60);
      const limit = clampInt(q.get('limit'), 180, 1, 1000);
      if (API_KEY) return `${CG_BASE}/onchain/networks/solana/pools/${addr}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`;
      return `${GT_BASE}/networks/solana/pools/${addr}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`;
    } },
];

function clampInt(raw, fallback, min, max) {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function send(res, status, body, contentType) {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  res.end(body);
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(filePath, (err, data) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, data, MIME[path.extname(filePath)] || 'application/octet-stream');
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');

    if (url.pathname === '/api/health') {
      return send(res, 200, JSON.stringify({
        ok: true,
        service: 'tailrisk',
        time: new Date().toISOString(),
        apiKeyConfigured: Boolean(API_KEY),
        plan: API_KEY ? PLAN : 'keyless',
        cacheEntries: cache.size,
      }), 'application/json; charset=utf-8');
    }

    if (url.pathname.startsWith('/api/')) {
      for (const route of ROUTES) {
        const m = url.pathname.match(route.match);
        if (!m) continue;
        if (req.method !== 'GET') return send(res, 405, JSON.stringify({ error: 'method_not_allowed' }), 'application/json');
        const target = route.upstream(url.searchParams, m);
        if (target === null && route.noKey) {
          const r = route.noKey();
          return send(res, r.status, r.body, r.contentType);
        }
        const result = await upstream(target, { headers: cgHeaders() });
        res.setHeader('X-TailRisk-Cache', result.fromCache ? 'HIT' : 'MISS');
        res.setHeader('X-TailRisk-Upstream', target);
        return send(res, result.status, result.body, result.contentType);
      }
      return send(res, 404, JSON.stringify({ error: 'unknown_api_route', path: url.pathname }), 'application/json; charset=utf-8');
    }

    if (req.method !== 'GET') return send(res, 405, 'Method not allowed', 'text/plain');
    return serveStatic(req, res);
  } catch (err) {
    console.error(err);
    return send(res, 500, JSON.stringify({ error: 'server_error', message: err.message }), 'application/json; charset=utf-8');
  }
});

server.listen(PORT, () => {
  console.log(`TailRisk listening on http://localhost:${PORT}`);
  console.log(`CoinGecko: ${API_KEY ? `${PLAN} key configured (${CG_BASE})` : 'keyless public API; onchain via GeckoTerminal'}`);
});
