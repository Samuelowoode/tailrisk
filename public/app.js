// TailRisk frontend — vanilla JS, no dependencies, no chart CDN.
// Every number comes from the /api/* proxy (live CoinGecko API data).
// Failed calls render an honest error; nothing is ever invented.
'use strict';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- formatting
function fmtPrice(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  if (v >= 1000) return '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  if (v >= 1) return '$' + v.toFixed(2);
  if (v >= 0.01) return '$' + v.toFixed(4);
  return '$' + v.toPrecision(3);
}
function fmtCompact(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 1e12) return '$' + (v / 1e12).toFixed(2) + 'T';
  if (abs >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
  if (abs >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
  return '$' + v.toFixed(0);
}
function fmtPct(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  return (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
}
function pctClass(v) { return v == null ? '' : (v >= 0 ? 'up' : 'down'); }
function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d) ? '—' : d.toLocaleString();
}

// ---------------------------------------------------------------- state
const state = {
  tab: 'rwa',
  rows: { rwa: [], pools: [], coins: [] },
  loaded: { rwa: false, pools: false, coins: false },
  loadError: { rwa: '', pools: '', coins: '' },
  fetchedAt: { rwa: null, pools: null, coins: null },
  sortKey: 'mcap', sortDir: -1,
  selected: null,          // { kind, id, name, symbol, price, change24h, volume, mcap, fdv, liquidity, assetType, image, poolAddress }
  series: null,            // [{ t, price }] for the selected asset
  seriesSource: '',
  seriesError: '',
  days: 30,
  compare: [],             // [{ key, label, series, color }]
};
const COMPARE_COLORS = ['#38bdf8', '#a78bfa', '#34d399'];

// ---------------------------------------------------------------- fetch helper
async function fetchJSON(path) {
  try {
    const res = await fetch(path);
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* non-JSON upstream error */ }
    if (!res.ok) {
      const msg = (data && (data.error_message || data.message || data.error)) || text.slice(0, 200) || `HTTP ${res.status}`;
      return { ok: false, status: res.status, error: msg, data };
    }
    return { ok: true, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, error: `Network error: ${e.message}` };
  }
}

// ---------------------------------------------------------------- header tickers
async function loadTickers() {
  const r = await fetchJSON('/api/simple-price');
  if (!r.ok) {
    $('data-stamp').textContent = `Live prices unavailable (${r.error}). Retrying in 60s.`;
    return;
  }
  const sol = r.data.solana, btc = r.data.bitcoin;
  $('sol-price').textContent = fmtPrice(sol?.usd);
  $('btc-price').textContent = fmtPrice(btc?.usd);
  $('sol-change').textContent = fmtPct(sol?.usd_24h_change);
  $('sol-change').className = pctClass(sol?.usd_24h_change);
  $('btc-change').textContent = fmtPct(btc?.usd_24h_change);
  $('btc-change').className = pctClass(btc?.usd_24h_change);
  $('data-stamp').textContent = `Data: CoinGecko API · updated ${new Date().toLocaleTimeString()}`;
}

// ---------------------------------------------------------------- screener data
function normalizeRWA(item) {
  const m = item.tokenized_market_data || {};
  return {
    kind: 'rwa', id: item.id, name: item.name, symbol: (item.symbol || '').toUpperCase(),
    assetType: item.asset_type || '—', image: item.image || '',
    price: m.current_price, change24h: m.price_change_percentage_24h,
    volume: m.total_volume, mcap: m.market_cap, fdv: null, liquidity: null,
    updated: m.last_updated,
  };
}
function normalizePool(attr) {
  const p = attr.price_change_percentage || {};
  const v = attr.volume_usd || {};
  return {
    kind: 'pool', id: attr.address, poolAddress: attr.address, name: attr.name || attr.pool_name || attr.address,
    symbol: '', assetType: 'solana pool', image: '',
    price: attr.base_token_price_usd ? Number(attr.base_token_price_usd) : null,
    change24h: p.h24 != null ? Number(p.h24) : null,
    volume: v.h24 != null ? Number(v.h24) : null,
    mcap: attr.market_cap_usd ? Number(attr.market_cap_usd) : null,
    fdv: attr.fdv_usd ? Number(attr.fdv_usd) : null,
    liquidity: attr.reserve_in_usd ? Number(attr.reserve_in_usd) : null,
    updated: attr.pool_created_at, created: attr.pool_created_at,
  };
}
function normalizeCoin(item) {
  return {
    kind: 'coin', id: item.id, name: item.name, symbol: (item.symbol || '').toUpperCase(),
    assetType: 'coin', image: item.image || '',
    price: item.current_price, change24h: item.price_change_percentage_24h,
    volume: item.total_volume, mcap: item.market_cap, fdv: item.fully_diluted_valuation,
    liquidity: null, updated: item.last_updated, rank: item.market_cap_rank,
  };
}

async function loadTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $('wrap-asset-type').style.display = tab === 'rwa' ? '' : 'none';
  $('wrap-min-liq').style.display = tab === 'pools' ? '' : 'none';
  $('lookup').hidden = tab !== 'coins';
  if (state.loaded[tab]) { renderTable(); return; }
  $('screener-body').innerHTML = '<tr><td colspan="7" class="muted">Loading live data from the CoinGecko API…</td></tr>';
  $('table-error').innerHTML = '';

  if (tab === 'rwa') {
    const [markets, list] = await Promise.all([fetchJSON('/api/rwas/markets?per_page=100'), fetchJSON('/api/rwas/list')]);
    if (!markets.ok) { state.loadError.rwa = markets.error; renderTable(); return; }
    state.rows.rwa = (Array.isArray(markets.data) ? markets.data : []).map(normalizeRWA);
    const types = [...new Set(state.rows.rwa.map((r) => r.assetType))].sort();
    $('f-type').innerHTML = '<option value="">All types</option>' + types.map((t) => `<option>${esc(t)}</option>`).join('');
    state.fetchedAt.rwa = new Date();
    state.loaded.rwa = true;
    $('count-rwa').textContent = `(${state.rows.rwa.length})`;
    $('table-meta').textContent = `Source: GET /rwas/markets (per_page=100). ${Array.isArray(list.data) ? list.data.length : '—'} tokenized assets in the full catalogue (GET /rwas/list).`;
  }
  if (tab === 'pools') {
    const [trending, fresh] = await Promise.all([fetchJSON('/api/onchain/trending_pools'), fetchJSON('/api/onchain/new_pools')]);
    if (!trending.ok) { state.loadError.pools = trending.error; renderTable(); return; }
    const seen = new Set();
    const rows = [];
    for (const src of [trending.data?.data || [], fresh.ok ? (fresh.data?.data || []) : []]) {
      for (const p of src) {
        const addr = p.attributes?.address;
        if (!addr || seen.has(addr)) continue;
        seen.add(addr);
        rows.push(normalizePool(p.attributes));
      }
    }
    state.rows.pools = rows;
    state.fetchedAt.pools = new Date();
    state.loaded.pools = true;
    $('count-pools').textContent = `(${rows.length})`;
    $('table-meta').textContent = 'Source: GET /onchain/networks/solana/trending_pools + new_pools (trending first, then newest, de-duplicated by pool address).';
  }
  if (tab === 'coins') {
    const r = await fetchJSON('/api/coins/markets?per_page=50');
    if (!r.ok) { state.loadError.coins = r.error; renderTable(); return; }
    state.rows.coins = (Array.isArray(r.data) ? r.data : []).map(normalizeCoin);
    state.fetchedAt.coins = new Date();
    state.loaded.coins = true;
    $('count-coins').textContent = `(${state.rows.coins.length})`;
    $('table-meta').textContent = 'Source: GET /coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50.';
  }
  renderTable();
}

// ---------------------------------------------------------------- table
const COLUMNS = {
  rwa: [
    { key: 'name', label: 'Asset', get: (r) => r.name },
    { key: 'price', label: 'Price', get: (r) => r.price },
    { key: 'change', label: '24h %', get: (r) => r.change24h },
    { key: 'volume', label: '24h Volume', get: (r) => r.volume },
    { key: 'mcap', label: 'Market Cap', get: (r) => r.mcap },
    { key: 'type', label: 'Type', get: (r) => r.assetType },
  ],
  pools: [
    { key: 'name', label: 'Pool', get: (r) => r.name },
    { key: 'price', label: 'Price (USD)', get: (r) => r.price },
    { key: 'change', label: '24h %', get: (r) => r.change24h },
    { key: 'volume', label: '24h Volume', get: (r) => r.volume },
    { key: 'liquidity', label: 'Liquidity', get: (r) => r.liquidity },
    { key: 'fdv', label: 'FDV', get: (r) => r.fdv },
  ],
  coins: [
    { key: 'name', label: 'Coin', get: (r) => r.name },
    { key: 'price', label: 'Price', get: (r) => r.price },
    { key: 'change', label: '24h %', get: (r) => r.change24h },
    { key: 'volume', label: '24h Volume', get: (r) => r.volume },
    { key: 'mcap', label: 'Market Cap', get: (r) => r.mcap },
    { key: 'fdv', label: 'FDV', get: (r) => r.fdv },
  ],
};

function filteredRows() {
  const q = $('f-search').value.trim().toLowerCase();
  const type = $('f-type').value;
  const minLiq = Number($('f-minliq').value) || 0;
  const minVol = Number($('f-minvol').value) || 0;
  const chMin = $('f-chmin').value === '' ? null : Number($('f-chmin').value);
  const chMax = $('f-chmax').value === '' ? null : Number($('f-chmax').value);
  let rows = state.rows[state.tab].filter((r) => {
    if (q && !(r.name.toLowerCase().includes(q) || r.symbol.toLowerCase().includes(q))) return false;
    if (state.tab === 'rwa' && type && r.assetType !== type) return false;
    if (state.tab === 'pools' && minLiq && !(r.liquidity >= minLiq)) return false;
    if (minVol && !(r.volume >= minVol)) return false;
    if (chMin != null && !(r.change24h >= chMin)) return false;
    if (chMax != null && !(r.change24h <= chMax)) return false;
    return true;
  });
  const col = COLUMNS[state.tab].find((c) => c.key === state.sortKey) || COLUMNS[state.tab][0];
  const dir = state.sortDir;
  rows = [...rows].sort((a, b) => {
    const av = col.get(a), bv = col.get(b);
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'string') return dir * av.localeCompare(bv);
    return dir * (av - bv);
  });
  return rows;
}

function renderTable() {
  const tab = state.tab;
  const cols = COLUMNS[tab];
  $('screener-head').innerHTML = '<tr>' + cols.map((c) =>
    `<th data-sort="${c.key}">${esc(c.label)}${state.sortKey === c.key ? (state.sortDir === 1 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr>';
  const err = state.loadError[tab];
  if (err) {
    $('table-error').innerHTML = `<div class="error"><b>Live data failed to load.</b> ${esc(err)}<br><span class="small">No numbers are shown instead — please retry. <button id="retry-load" style="margin-left:8px">Retry</button></span></div>`;
    $('retry-load').onclick = () => { state.loaded[tab] = false; state.loadError[tab] = ''; loadTab(tab); };
    $('screener-body').innerHTML = '';
    return;
  }
  $('table-error').innerHTML = '';
  const rows = filteredRows();
  if (!rows.length) {
    $('screener-body').innerHTML = '<tr><td colspan="7" class="muted">No assets match the current filters.</td></tr>';
    return;
  }
  $('screener-body').innerHTML = rows.map((r) => {
    const sel = state.selected && state.selected.kind === r.kind && state.selected.id === r.id;
    const img = r.image ? `<img src="${esc(r.image)}" alt="" onerror="this.style.display='none'">` : '';
    const cells = cols.map((c) => {
      if (c.key === 'name') return `<td><span class="namecell">${img}${esc(r.name)} <span class="sym">${esc(r.symbol)}</span></span></td>`;
      if (c.key === 'price') return `<td>${fmtPrice(r.price)}</td>`;
      if (c.key === 'change') return `<td class="${pctClass(r.change24h)}">${fmtPct(r.change24h)}</td>`;
      if (c.key === 'volume' || c.key === 'mcap' || c.key === 'fdv' || c.key === 'liquidity') return `<td>${fmtCompact(r[c.key])}</td>`;
      if (c.key === 'type') return `<td><span class="badge">${esc(r.assetType)}</span></td>`;
      return `<td>${esc(String(c.get(r) ?? '—'))}</td>`;
    }).join('');
    return `<tr data-kind="${r.kind}" data-id="${esc(r.id)}" class="${sel ? 'selected' : ''}">${cells}</tr>`;
  }).join('');
  document.querySelectorAll('#screener-body tr[data-id]').forEach((tr) => {
    tr.onclick = () => {
      const row = state.rows[state.tab].find((r) => r.kind === tr.dataset.kind && r.id === tr.dataset.id);
      if (row) selectAsset(row);
    };
  });
}

// ---------------------------------------------------------------- SVG chart
function lineChart(points, { color = '#38bdf8', height = 260, label = '' } = {}) {
  if (!points || points.length < 2) return '<p class="muted">Not enough points to draw a chart.</p>';
  const W = 900, H = height, padL = 8, padR = 8, padT = 14, padB = 22;
  const vals = points.map((p) => p.price);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  const x = (i) => padL + (i / (points.length - 1)) * (W - padL - padR);
  const y = (v) => padT + (1 - (v - min) / span) * (H - padT - padB);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${H - padB} L${x(0).toFixed(1)},${H - padB} Z`;
  const first = new Date(points[0].t).toLocaleDateString();
  const last = new Date(points[points.length - 1].t).toLocaleDateString();
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label || 'Price chart')}">
    <path d="${area}" fill="${color}" opacity="0.12" />
    <path d="${line}" fill="none" stroke="${color}" stroke-width="2" />
    <text x="${padL}" y="12" fill="#8b9bb4" font-size="12">${fmtPrice(max)}</text>
    <text x="${padL}" y="${H - 6}" fill="#8b9bb4" font-size="12">${first} → ${last} · low ${fmtPrice(min)}</text>
  </svg>`;
}

function multiChart(seriesList) {
  const W = 900, H = 280, padL = 8, padR = 8, padT = 14, padB = 22;
  let paths = '';
  for (const s of seriesList) {
    const pts = s.series;
    if (pts.length < 2) continue;
    const rebased = pts.map((p) => ({ t: p.t, price: (p.price / pts[0].price) * 100 }));
    const vals = rebased.map((p) => p.price);
    const min = Math.min(...vals), max = Math.max(...vals);
    const span = (max - min) || 1;
    const x = (i) => padL + (i / (rebased.length - 1)) * (W - padL - padR);
    const y = (v) => padT + (1 - (v - min) / span) * (H - padT - padB);
    paths += `<path d="${rebased.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" />`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Normalised comparison chart">${paths}</svg>`;
}

// ---------------------------------------------------------------- detail
async function selectAsset(row) {
  state.selected = row;
  state.series = null;
  state.seriesError = '';
  $('detail').hidden = false;
  $('detail-title').textContent = `${row.name}${row.symbol ? ` (${row.symbol})` : ''}`;
  $('detail-error').innerHTML = '';
  $('detail-chart').innerHTML = '<p class="muted">Loading history…</p>';
  $('risk-panel').innerHTML = '<p class="muted">Loading…</p>';
  $('backtest-result').innerHTML = '<p class="muted">Run a backtest once the price history has loaded.</p>';
  document.querySelectorAll('#chart-ranges .range').forEach((b) => b.classList.toggle('active', Number(b.dataset.days) === state.days));
  renderTable();
  await loadSeries();
  $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadSeries() {
  const a = state.selected;
  if (!a) return;
  const days = state.days;
  if (a.kind === 'coin') {
    const r = await fetchJSON(`/api/coins/${encodeURIComponent(a.id)}/market_chart?days=${days}`);
    if (!r.ok) { state.seriesError = r.error; renderDetailError(); return; }
    state.series = (r.data.prices || []).map(([t, price]) => ({ t, price }));
    state.seriesSource = `GET /coins/${a.id}/market_chart?vs_currency=usd&days=${days}`;
  } else if (a.kind === 'pool') {
    const r = await fetchJSON(`/api/onchain/pools/${encodeURIComponent(a.poolAddress)}/ohlcv?timeframe=day&aggregate=1&limit=${days}`);
    if (!r.ok) { state.seriesError = r.error; renderDetailError(); return; }
    const list = r.data?.data?.attributes?.ohlcv_list || [];
    state.series = list.map(([t, _o, _h, _l, c]) => ({ t: t * 1000, price: Number(c) })).sort((x, y) => x.t - y.t);
    state.seriesSource = `GET /onchain/networks/solana/pools/${a.poolAddress}/ohlcv/day (daily closes)`;
    // Pool detail for reserves / locked liquidity.
    const d = await fetchJSON(`/api/onchain/pools/${encodeURIComponent(a.poolAddress)}`);
    if (d.ok) {
      const attr = d.data?.data?.attributes || {};
      a.liquidity = attr.reserve_in_usd ? Number(attr.reserve_in_usd) : a.liquidity;
      a.lockedLiq = attr.locked_liquidity_percentage;
      a.poolCreated = attr.pool_created_at;
    }
  } else if (a.kind === 'rwa') {
    const r = await fetchJSON(`/api/rwas/${encodeURIComponent(a.id)}/market_chart?days=${days}`);
    if (!r.ok) { state.seriesError = r.error; renderDetailError(); return; }
    state.series = (r.data.prices || []).map(([t, price]) => ({ t, price }));
    state.seriesSource = `GET /rwas/${a.id}/market_chart?vs_currency=usd&days=${days}`;
  }
  renderDetail();
}

function renderDetailError() {
  const a = state.selected;
  $('detail-error').innerHTML = `<div class="error"><b>History unavailable for ${esc(a.name)}.</b> ${esc(state.seriesError)}<br><span class="small">The screener figures above are still live. No chart, risk or backtest numbers are shown for this asset because they would need invented prices.</span></div>`;
  $('detail-chart').innerHTML = '';
  $('chart-source').textContent = '';
  $('risk-panel').innerHTML = '<p class="muted">Risk metrics need a real price history, which is unavailable for this asset right now (see the note above).</p>';
  renderStats();
}

function renderStats() {
  const a = state.selected;
  if (!a) return;
  const stats = [
    ['Price', fmtPrice(a.price)],
    ['24h change', fmtPct(a.change24h)],
    ['24h volume', fmtCompact(a.volume)],
    ['Market cap', fmtCompact(a.mcap)],
    ['FDV', fmtCompact(a.fdv)],
  ];
  if (a.kind === 'pool') {
    stats.push(['Liquidity (reserves)', fmtCompact(a.liquidity)]);
    if (a.lockedLiq != null) stats.push(['Locked liquidity', `${Number(a.lockedLiq).toFixed(1)}%`]);
    if (a.poolCreated) stats.push(['Pool created', fmtTime(a.poolCreated)]);
  }
  if (a.kind === 'rwa') stats.push(['Asset type', a.assetType]);
  if (a.updated) stats.push(['Last updated', fmtTime(a.updated)]);
  $('detail-stats').innerHTML = stats.map(([k, v]) =>
    `<div class="stat"><div class="k">${esc(k)}</div><div class="v ${k === '24h change' ? pctClass(a.change24h) : ''}">${esc(v)}</div></div>`).join('');
}

function riskMetrics(closes) {
  const returns = [];
  for (let i = 1; i < closes.length; i++) returns.push(closes[i] / closes[i - 1] - 1);
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / Math.max(returns.length - 1, 1);
  const volAnnual = Math.sqrt(variance) * Math.sqrt(365) * 100;
  let peak = closes[0], maxDD = 0;
  for (const p of closes) {
    if (p > peak) peak = p;
    maxDD = Math.min(maxDD, p / peak - 1);
  }
  return { n: closes.length, volAnnual, maxDD, first: closes[0], last: closes[closes.length - 1] };
}

function renderDetail() {
  const a = state.selected;
  $('detail-error').innerHTML = '';
  renderStats();
  if (!state.series || state.series.length < 2) {
    $('detail-chart').innerHTML = '<p class="muted">No usable price history was returned for this asset.</p>';
    $('risk-panel').innerHTML = '<p class="muted">Risk metrics need a real price history.</p>';
    return;
  }
  $('detail-chart').innerHTML = lineChart(state.series, { label: `${a.name} price, last ${state.days} days` });
  $('chart-source').textContent = `Chart source: ${state.seriesSource} · ${state.series.length} points.`;
  const closes = state.series.map((p) => p.price);
  const m = riskMetrics(closes);
  const shockLoss = 1000 * 0.10;
  const fdvNote = (a.fdv && a.mcap)
    ? `FDV / market cap is ${(a.fdv / a.mcap).toFixed(2)}× — a high ratio means a lot of supply is not yet circulating, which can dilute holders.`
    : 'FDV / market-cap ratio is not available for this asset (one of the two figures was not returned).';
  const holderNote = a.kind === 'pool'
    ? 'Holder concentration: the pool endpoint does not return holder counts or distribution, so no holder-concentration figure is shown rather than an invented one.'
    : 'Holder concentration: not returned for this asset type by the endpoints used.';
  $('risk-panel').innerHTML = `
    <dl class="kv">
      <dt>Period</dt><dd>${m.n} daily closes (${state.days}d)</dd>
      <dt>30d volatility (annualised)</dt><dd>${m.volAnnual.toFixed(1)}%</dd>
      <dt>Max drawdown (period)</dt><dd class="down">${(m.maxDD * 100).toFixed(2)}%</dd>
      <dt>Period return</dt><dd class="${pctClass((m.last / m.first - 1) * 100)}">${fmtPct((m.last / m.first - 1) * 100)}</dd>
      <dt>−10% shock on $1,000</dt><dd>$1,000 → $900.00 (loss $${shockLoss.toFixed(2)})</dd>
    </dl>
    <p class="formula">Volatility = std. dev. of daily returns × √365, annualised. Max drawdown = largest peak-to-trough fall in the period. The −10% shock is a simple arithmetic scenario on a hypothetical $1,000 position — it is not a prediction, and a real position can lose more than 10%, including everything, in long-tail assets.</p>
    <p class="formula">${esc(fdvNote)}</p>
    <p class="formula">${esc(holderNote)}</p>
    <p class="formula"><b>Warning:</b> long-tail pools can lose most of their liquidity in hours, and thin markets can move far more than 10% in a day. Treat every figure here as informational, not advice.</p>`;
  runBacktest();
}

// ---------------------------------------------------------------- backtester
function runBacktest() {
  const out = $('backtest-result');
  if (!state.series || state.series.length < 10) {
    out.innerHTML = '<p class="muted">Not enough price history to run a backtest.</p>';
    return;
  }
  const strategy = $('bt-strategy').value;
  const shortW = Math.max(2, Number($('bt-short').value) || 10);
  const longW = Math.max(shortW + 1, Number($('bt-long').value) || 30);
  const capital0 = Math.max(100, Number($('bt-capital').value) || 1000);
  const closes = state.series.map((p) => p.price);
  const sma = (arr, w, i) => {
    if (i + 1 < w) return null;
    let s = 0;
    for (let k = i - w + 1; k <= i; k++) s += arr[k];
    return s / w;
  };
  let equity = capital0, peak = capital0, maxDD = 0, trades = 0, prevPos = 0;
  const curve = [{ t: state.series[0].t, price: capital0 }];
  const buyHoldCurve = [{ t: state.series[0].t, price: capital0 }];
  for (let i = 1; i < closes.length; i++) {
    let pos = 0;
    if (strategy === 'sma') {
      const s = sma(closes, shortW, i), l = sma(closes, longW, i);
      pos = (s != null && l != null && s > l) ? 1 : 0;
    } else {
      const look = Math.min(shortW, i);
      pos = closes[i] > closes[i - look] ? 1 : 0;
    }
    if (pos !== prevPos) trades++;
    prevPos = pos;
    if (pos === 1) equity *= closes[i] / closes[i - 1];
    if (equity > peak) peak = equity;
    maxDD = Math.min(maxDD, equity / peak - 1);
    curve.push({ t: state.series[i].t, price: equity });
    buyHoldCurve.push({ t: state.series[i].t, price: capital0 * closes[i] / closes[0] });
  }
  const totalReturn = (equity / capital0 - 1) * 100;
  const bhReturn = (closes[closes.length - 1] / closes[0] - 1) * 100;
  const stratName = strategy === 'sma' ? `SMA crossover (${shortW}/${longW}d)` : `Momentum (lookback ${shortW}d)`;
  out.innerHTML = `
    <dl class="kv">
      <dt>Strategy</dt><dd>${esc(stratName)}</dd>
      <dt>Starting capital</dt><dd>$${capital0.toLocaleString()}</dd>
      <dt>Final equity (strategy)</dt><dd>$${equity.toFixed(2)} (${fmtPct(totalReturn)})</dd>
      <dt>Buy &amp; hold</dt><dd>$${(capital0 * closes[closes.length - 1] / closes[0]).toFixed(2)} (${fmtPct(bhReturn)})</dd>
      <dt>Max drawdown (strategy)</dt><dd class="down">${(maxDD * 100).toFixed(2)}%</dd>
      <dt>Trades (position changes)</dt><dd>${trades}</dd>
    </dl>
    ${lineChart(curve, { color: '#38bdf8', height: 220, label: 'Backtest equity curve' })}
    <p class="formula">Equity curve above is the strategy (blue). Buy &amp; hold ended at $${(capital0 * closes[closes.length - 1] / closes[0]).toFixed(2)}. Paper trading only: no fees, no slippage, trades at the daily close, and past performance is not a predictor of future results.</p>`;
}

// ---------------------------------------------------------------- compare
async function addToCompare() {
  const a = state.selected;
  if (!a) return;
  const key = `${a.kind}:${a.id}`;
  if (state.compare.some((c) => c.key === key)) { $('compare-hint').textContent = 'Already in the comparison.'; return; }
  if (state.compare.length >= 3) { $('compare-hint').textContent = 'Compare holds up to 3 assets — remove one first.'; return; }
  $('compare-hint').textContent = 'Loading history…';
  // Reuse the currently loaded series when it matches the selected asset.
  let series = state.series;
  if (!series || state.seriesError) {
    // Fall back to a fresh fetch at the current range.
    const prev = state.selected;
    await loadSeries();
    series = state.series;
    state.selected = prev;
  }
  if (!series || series.length < 2) { $('compare-hint').textContent = 'No usable history for this asset, so it cannot be compared.'; return; }
  state.compare.push({ key, label: a.name, series: [...series], color: COMPARE_COLORS[state.compare.length] });
  $('compare-hint').textContent = '';
  renderCompare();
}

function renderCompare() {
  const card = $('compare-card');
  if (!state.compare.length) { card.hidden = true; return; }
  card.hidden = false;
  $('compare-tray').innerHTML = state.compare.map((c) =>
    `<span class="chip"><i style="display:inline-block;width:12px;height:3px;background:${c.color};border-radius:2px"></i>${esc(c.label)} <button data-remove="${esc(c.key)}" aria-label="Remove ${esc(c.label)}">×</button></span>`).join('');
  document.querySelectorAll('#compare-tray [data-remove]').forEach((b) => {
    b.onclick = () => { state.compare = state.compare.filter((c) => c.key !== b.dataset.remove); renderCompare(); };
  });
  $('compare-chart').innerHTML = multiChart(state.compare);
}

// ---------------------------------------------------------------- coin lookup
async function lookupCoin() {
  const q = $('lookup-q').value.trim();
  const box = $('lookup-results');
  if (!q) return;
  box.innerHTML = '<span class="muted small">Searching…</span>';
  const r = await fetchJSON(`/api/search?query=${encodeURIComponent(q)}`);
  if (!r.ok) { box.innerHTML = `<span class="error" style="padding:6px 10px">Search failed: ${esc(r.error)}</span>`; return; }
  const coins = (r.data.coins || []).slice(0, 5);
  if (!coins.length) { box.innerHTML = '<span class="muted small">No coins found.</span>'; return; }
  box.innerHTML = coins.map((c) =>
    `<button class="ghost" data-coin="${esc(c.id)}" data-name="${esc(c.name)}" data-symbol="${esc((c.symbol || '').toUpperCase())}">${esc(c.name)} (${esc((c.symbol || '').toUpperCase())})${c.market_cap_rank ? ' · #' + c.market_cap_rank : ''}</button>`).join('');
  box.querySelectorAll('[data-coin]').forEach((b) => {
    b.onclick = () => {
      const row = { kind: 'coin', id: b.dataset.coin, name: b.dataset.name, symbol: b.dataset.symbol, price: null, change24h: null, volume: null, mcap: null, fdv: null, liquidity: null, image: '', assetType: 'coin' };
      selectAsset(row);
    };
  });
}

// ---------------------------------------------------------------- wiring
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => loadTab(b.dataset.tab)));
['f-search', 'f-type', 'f-minliq', 'f-minvol', 'f-chmin', 'f-chmax'].forEach((id) =>
  $(id).addEventListener('input', () => renderTable()));
$('f-clear').addEventListener('click', () => {
  ['f-search', 'f-minliq', 'f-minvol', 'f-chmin', 'f-chmax'].forEach((id) => { $(id).value = ''; });
  $('f-type').value = '';
  renderTable();
});
$('screener-head').addEventListener('click', (e) => {
  const th = e.target.closest('th[data-sort]');
  if (!th) return;
  const key = th.dataset.sort;
  if (state.sortKey === key) state.sortDir *= -1;
  else { state.sortKey = key; state.sortDir = key === 'name' || key === 'type' ? 1 : -1; }
  renderTable();
});
document.querySelectorAll('#chart-ranges .range').forEach((b) => b.addEventListener('click', () => {
  state.days = Number(b.dataset.days);
  document.querySelectorAll('#chart-ranges .range').forEach((x) => x.classList.toggle('active', x === b));
  if (state.selected) loadSeries();
}));
$('bt-run').addEventListener('click', runBacktest);
$('bt-strategy').addEventListener('change', () => { $('bt-long').disabled = $('bt-strategy').value !== 'sma'; });
$('add-compare').addEventListener('click', addToCompare);
$('lookup-go').addEventListener('click', lookupCoin);
$('lookup-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') lookupCoin(); });

loadTickers();
setInterval(loadTickers, 60_000);
loadTab('rwa');
