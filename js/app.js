/* Spreads & Valuation — UI. Every input writes into `state`, the engine re-runs, and the active tab re-renders
   (focus, caret and scroll are restored so typing is uninterrupted). */
(() => {
  'use strict';
  const { SECTIONS, METHODS, PCT_METHODS, CF_ROWS, RATIO_GROUPS, RATIO_INDEX } = SV;
  // line catalogue for the current model (standard lines plus the user's own added lines)
  const lines = () => (res ? res.lines : SV.LINES);
  const by = () => (res ? res.by : SV.BY);
  const C = BudgetCharts;
  let state = SVStore.load(), res = null, stmt = 'is', hideEmpty = true;
  let tab = 'dashboard', assumeMode = 'simple', showAllLines = false, showGrowth = true;
  try { tab = localStorage.getItem('sv:tab') || 'dashboard'; assumeMode = localStorage.getItem('sv:assumeMode') || 'simple'; } catch (e) { /* ignore */ }
  const $ = id => document.getElementById(id);
  const view = $('view');

  // ------------------------------------------------------------ formatting
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function fmtN(v) {
    if (!isFinite(v)) return '–';
    const r = Math.round(v);
    if (r === 0) return '–';
    const s = Math.abs(r).toLocaleString('en-US');
    return r < 0 ? '(' + s + ')' : s;
  }
  function fmtR(v, f) {
    if (!isFinite(v)) return 'n/a';
    switch (f) {
      case 'pct': return (v * 100).toFixed(1) + '%';
      case 'x': return v.toFixed(2) + 'x';
      case 'days': return String(Math.round(v));
      case 'num1': return v.toFixed(1);
      case 'num2': return v.toFixed(2);
      default: return fmtN(v);
    }
  }
  const pct1 = v => (isFinite(v) ? (v * 100).toFixed(1) + '%' : 'n/a');
  const cur = () => state.meta.currency || '';
  const money = v => (isFinite(v) ? (v < 0 ? '(' + cur() + ' ' + Math.abs(Math.round(v)).toLocaleString('en-US') + ')' : cur() + ' ' + Math.round(v).toLocaleString('en-US')) : 'n/a');
  const perShare = v => (isFinite(v) ? cur() + ' ' + v.toFixed(2) : 'n/a');
  const yl = i => res.years[i] + (i < res.H ? 'A' : 'E');
  const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const numCls = v => (isFinite(v) && Math.round(v) < 0 ? ' class="neg"' : '');

  // ------------------------------------------------------------ state paths
  function walk(path, create) {
    const parts = path.split('.');
    let o = state;
    for (let k = 0; k < parts.length - 1; k++) {
      const p = parts[k];
      if (p[0] === '#') { o = (o || []).find(x => x.id === p.slice(1)); if (!o) return null; continue; }
      if (o[p] == null) { if (!create) return null; o[p] = /^\d+$/.test(parts[k + 1]) ? [] : {}; }
      o = o[p];
    }
    return { o, key: parts[parts.length - 1] };
  }
  function getP(path, i) {
    const w = walk(path, false); if (!w || !w.o) return undefined;
    const v = w.o[w.key];
    return i == null ? v : (Array.isArray(v) ? v[i] : undefined);
  }
  function setP(path, i, val) {
    const w = walk(path, true); if (!w || !w.o) return;
    if (i == null) { w.o[w.key] = val; return; }
    if (!Array.isArray(w.o[w.key])) w.o[w.key] = [];
    w.o[w.key][i] = val;
  }
  function parseNum(s) {
    s = String(s).trim().replace(/,/g, '').replace(/\s/g, '');
    if (s === '' || s === '-') return '';
    const neg = /^\(.*\)$/.test(s); if (neg) s = s.slice(1, -1);
    const n = parseFloat(s);
    return isFinite(n) ? (neg ? -n : n) : '';
  }
  const disp = v => (v === '' || v == null || !isFinite(+v) ? '' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 4 }));

  // ------------------------------------------------------------ widgets
  const cell = (path, i, v, o) => {
    o = o || {};
    return '<input class="cell' + (o.text ? ' text' : '') + '" data-p="' + path + '"' + (i != null ? ' data-i="' + i + '"' : '') + ' data-t="' + (o.text ? 's' : 'n') + '"' +
      ' value="' + esc(o.text ? (v || '') : disp(v)) + '"' + (o.text ? '' : ' inputmode="decimal"') + (o.dis ? ' disabled' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + ' aria-label="' + esc(o.label || path) + '">';
  };
  const field = (label, path, v, o) => {
    o = o || {};
    if (o.type === 'check') return '<label class="field check"><input type="checkbox" data-p="' + path + '" data-t="b"' + (v ? ' checked' : '') + '>' + esc(label) + '</label>';
    if (o.options) return '<label class="field">' + esc(label) + '<select data-p="' + path + '" data-t="s">' + o.options.map(x => '<option value="' + esc(x[0]) + '"' + (String(v) === String(x[0]) ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select></label>';
    return '<label class="field">' + esc(label) + '<input data-p="' + path + '" data-t="' + (o.text ? 's' : 'n') + '" value="' + esc(o.text ? (v || '') : o.plain ? (v == null ? '' : String(v)) : disp(v)) + '"' + (o.text ? '' : ' inputmode="decimal"') + '></label>';
  };
  const select = (path, i, v, options, label) => '<select data-p="' + path + '"' + (i != null ? ' data-i="' + i + '"' : '') + ' data-t="s" aria-label="' + esc(label || path) + '">' +
    options.map(x => '<option value="' + esc(x[0]) + '"' + (String(v) === String(x[0]) ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select>';
  const hcls = i => (i < res.H ? ' class="h"' : '');
  function yearHead(first, idxs, extra) {
    return '<thead><tr><th>' + esc(first) + '</th>' + (extra || '') + idxs.map(i => '<th' + hcls(i) + '>' + yl(i) + '</th>').join('') + '</tr></thead>';
  }
  const range = (a, b) => { const r = []; for (let i = a; i < b; i++) r.push(i); return r; };
  const projIdx = () => range(res.H, res.N);
  const histIdx = () => range(0, res.H);
  const allIdx = () => range(0, res.N);
  const card = (title, body, extra, hint) => '<article class="card"><header class="card-h"><h2>' + title + '</h2>' + (extra || '') + (hint ? '<p class="hint">' + hint + '</p>' : '') + '</header>' + body + '</article>';
  const unitsTxt = () => ((state.meta.currency || '') + ' ' + (state.meta.units || '')).trim();

  // ------------------------------------------------------------ summary bar, sidebar status
  const tileHtml = (t, cls) => '<div class="' + cls + '"><div class="k">' + esc(t[0]) + '</div><div class="v">' + t[1] + '</div><div class="s ' + t[3] + '">' + esc(t[2]) + '</div></div>';
  function renderKPIs() {
    const tiles = allTiles();
    $('kpis').innerHTML = [0, 1, 5, 7].map(k => tileHtml(tiles[k], 'kpi')).join('');
    $('unitsLabel').textContent = unitsTxt() ? 'Amounts in ' + unitsTxt() : '';
    // sidebar status markers
    const V = res.V, H = res.H, N = res.N;
    const histBad = histIdx().some(i => Math.abs(V.check[i]) > 0.5);
    const gap = projIdx().some(i => V.fundingGap[i] > 0.5);
    const covFail = res.covenants.some(c => projIdx().some(i => c.results[i] === false));
    const assumeEmpty = !Object.keys(state.assume || {}).length;
    const st = { spread: histBad ? ['bad', '!'] : ['ok', '✓'], assume: assumeEmpty ? ['warn', '•'] : ['ok', '✓'], debt: gap ? ['warn', '!'] : ['ok', '✓'], ratios: covFail ? ['bad', '!'] : ['', ''] };
    document.querySelectorAll('[data-status]').forEach(el => {
      const s = st[el.dataset.status] || ['', ''];
      el.className = 'st ' + s[0]; el.textContent = s[1];
      el.title = { spread: histBad ? 'A historical balance sheet does not balance' : 'History balances', assume: assumeEmpty ? 'No drivers yet' : 'Drivers set', debt: gap ? 'The plan has a funding gap' : 'No funding gap', ratios: covFail ? 'A covenant fails' : '' }[el.dataset.status] || '';
    });
    void N;
  }
  function allTiles() {
    const d = res.dcf, V = res.V, H = res.H, N = res.N, P = res.P;
    const cagr = Math.pow(V.sales[N - 1] / V.sales[H - 1], 1 / P) - 1;
    const ebitdaM = res.ratios.ebitdaPct;
    let issues = 0;
    for (let i = 0; i < N; i++) if (Math.abs(V.check[i]) > 0.5) issues++;
    for (let i = H; i < N; i++) if (Math.abs(res.cf.reconcile[i]) > 0.5) issues++;
    let covTot = 0, covPass = 0;
    res.covenants.forEach(c => { for (let i = H; i < N; i++) if (c.results[i] !== null) { covTot++; if (c.results[i]) covPass++; } });
    const peakGap = Math.max.apply(null, V.fundingGap.slice(H));
    const tiles = [
      ['Equity value / share', perShare(d.perShare), isFinite(d.upside) ? (d.upside >= 0 ? '▲ ' : '▼ ') + pct1(Math.abs(d.upside)) + ' vs price ' + (isFinite(d.price) ? d.price.toFixed(2) : 'n/a') : 'add share price & shares', isFinite(d.upside) ? (d.upside >= 0 ? 'good' : 'bad') : ''],
      ['Enterprise value', fmtN(d.ev), 'terminal value ' + pct1(d.tvShare) + ' of EV', ''],
      ['WACC', pct1(d.wacc), 'Ke ' + pct1(d.waccBuild.ke) + ' · Kd after tax ' + pct1(d.waccBuild.kdAfterTax), ''],
      ['Revenue CAGR (projected)', pct1(cagr), res.years[H - 1] + '–' + res.years[N - 1], ''],
      ['EBITDA margin ' + res.years[N - 1], pct1(ebitdaM[N - 1]), 'last actual ' + pct1(ebitdaM[H - 1]), ''],
      ['Peak new money need', fmtN(peakGap), peakGap > 0 ? 'funding gap to finance' : 'no funding gap', peakGap > 0 ? 'bad' : 'good'],
      ['Covenants (projected)', covTot ? covPass + ' / ' + covTot : '–', covTot ? (covPass === covTot ? 'all tests pass' : (covTot - covPass) + ' test-years fail') : 'none defined', covTot ? (covPass === covTot ? 'good' : 'bad') : ''],
      ['Model checks', issues ? issues + ' issue' + (issues > 1 ? 's' : '') : '✓ Balanced', issues ? 'see balance check / reconciliation' : 'balance sheet & cash flow tie out', issues ? 'bad' : 'good']
    ];
    return tiles;
  }

  // ------------------------------------------------------------ DASHBOARD
  function tabDashboard() {
    const d = res.dcf, b = d.bridge;
    const kv = rows => '<div class="kv">' + rows.map(r => '<span' + (r[2] ? ' class="t"' : '') + '>' + r[0] + '</span><span' + (r[2] ? ' class="t"' : '') + '>' + r[1] + '</span>').join('') + '</div>';
    const val = kv([
      ['PV of projected FCFF', fmtN(d.sumPV)], ['PV of terminal value', fmtN(d.pvTV)], ['Enterprise value', fmtN(d.ev), 1],
      ['− Funded debt (' + d.valuationYear + ')', fmtN(-b.debt)], ['+ Cash & securities', fmtN(b.cash)], ['− Minority interest', fmtN(-b.minority)],
      ['− Preferred stock', fmtN(-b.pref)], ['+ Investments (non-operating)', fmtN(b.invest)], ['Equity value', fmtN(b.equity), 1],
      ['Shares outstanding', fmtN(d.shares)], ['Value per share', perShare(d.perShare), 1], ['Share price (' + d.valuationYear + ')', isFinite(d.price) ? d.price.toFixed(2) : 'n/a'],
      ['Upside / (downside)', pct1(d.upside)]
    ]);
    const V = res.V;
    const checks = [];
    const co = (kind, icon, html) => '<div class="callout ' + kind + '"><b class="i">' + icon + '</b><div>' + html + '</div></div>';
    const badBS = allIdx().filter(i => Math.abs(V.check[i]) > 0.5).map(yl);
    checks.push(badBS.length ? co('bad', '✕', 'Balance sheet does not balance in ' + badBS.join(', ') + '. Go to <button class="link" data-tab="spread">Company &amp; history</button> and check the inputs, or use “Other adjustment to R/E”.') : co('ok', '✓', 'Balance sheet balances in every year.'));
    const badCF = projIdx().filter(i => Math.abs(res.cf.reconcile[i]) > 0.5).map(yl);
    if (badCF.length) checks.push(co('bad', '✕', 'Cash flow does not reconcile in ' + badCF.join(', ') + '.'));
    const gapYears = projIdx().filter(i => V.fundingGap[i] > 0.5);
    checks.push(gapYears.length ? co('warn', '!', 'The plan needs new money in ' + gapYears.map(yl).join(', ') + ' (peak ' + fmtN(Math.max.apply(null, gapYears.map(i => V.fundingGap[i]))) + '). Add a loan or size the revolver under <button class="link" data-tab="debt">Debt &amp; funding</button>.') : co('ok', '✓', 'No funding gap: surplus cash builds up as marketable securities.'));
    res.covenants.forEach(c => {
      const fails = projIdx().filter(i => c.results[i] === false).map(yl);
      checks.push(co(fails.length ? 'bad' : 'ok', fails.length ? '✕' : '✓', esc(c.label) + ' ' + (c.op === '<=' ? '≤' : '≥') + ' ' + fmtR(c.threshold, c.fmt) + (fails.length ? ' fails in ' + fails.join(', ') : ' passes in every forecast year')));
    });
    const story = SVReport.story(state, res).map(p => '<p class="story">' + p + '</p>').join('');
    return card('What the model says', '<div class="stack">' + story + '</div>', '<button class="small" data-cmd="pdf">Create PDF report</button>') +
      card('Key figures', '<div class="tiles">' + allTiles().map(t => tileHtml(t, 'tile')).join('') + '</div>') +
      '<div class="grid-2">' +
      '<div class="span-2">' + card('Revenue, EBITDA and net profit', '<div class="chart" id="chRev"></div>', '<div class="legend" id="lgRev"></div>', 'Lighter bars are actual years; the rest are forecasts. Tap or hover for values.') + '</div>' +
      card('Free cash flow to firm (forecast)', '<div class="chart" id="chFcff"></div>', '', 'Cash the business generates after tax and investment, before financing. This is what the valuation discounts.') +
      card('Valuation summary', val, '', 'DCF at end of ' + d.valuationYear + ', ' + (d.terminal === 'exit' ? 'exit multiple ' + d.exitMultiple.toFixed(1) + 'x EBITDA' : 'long-term growth ' + pct1(d.g)) + (d.midYear ? ', mid-year discounting' : '') + '.') +
      '<div class="span-2">' + card('Checks &amp; covenants', '<div class="stack">' + checks.join('') + '</div>') + '</div>' +
      '</div>';
  }
  function afterDashboard() {
    const V = res.V, idx = allIdx();
    const c1 = cssVar('--series-1'), c2 = cssVar('--series-2'), c3 = cssVar('--series-3');
    const ebitda = idx.map(i => V.ebit[i] - V.depCogs[i] - V.depOpex[i] - V.goodwillImp[i] - V.otherAmort[i]);
    $('lgRev').innerHTML = [['Net sales', c1], ['EBITDA', c2], ['NPAUI', c3]].map(x => '<span><i style="background:' + x[1] + '"></i>' + x[0] + '</span>').join('');
    C.groupedBars($('chRev'), idx.map(i => String(res.years[i])), [
      { name: 'Net sales', values: idx.map(i => V.sales[i]), color: c1 },
      { name: 'EBITDA', values: ebitda, color: c2 },
      { name: 'NPAUI', values: idx.map(i => V.npaui[i]), color: c3 }
    ], fmtN, res.H);
    const r = res.dcf.rows;
    C.divergingBars($('chFcff'), r.year.map(String), r.fcff, fmtN, { pos: c1, neg: cssVar('--neg') }, k =>
      '<div class="tip-row">NOPAT<b>' + fmtN(r.nopat[k]) + '</b></div><div class="tip-row">+ D&amp;A<b>' + fmtN(r.da[k]) +
        '</b></div><div class="tip-row">+ Capex (net)<b>' + fmtN(r.capex[k]) + '</b></div><div class="tip-row">+ Δ working capital<b>' + fmtN(r.chgWC[k]) +
        '</b></div><div class="tip-row tip-total">FCFF<b>' + fmtN(r.fcff[k]) + '</b></div><div class="tip-row">PV<b>' + fmtN(r.pv[k]) + '</b></div>');
  }

  // ------------------------------------------------------------ HISTORICAL SPREAD
  function tabSpread() {
    const m = state.meta;
    const settings = '<div class="fields">' +
      field('First historical year', 'meta.firstYear', m.firstYear, { plain: 1 }) + field('Historical years (1–10)', 'meta.histYears', m.histYears) + field('Projection years (1–15)', 'meta.projYears', m.projYears) +
      field('Currency', 'meta.currency', m.currency, { text: 1 }) + field('Units', 'meta.units', m.units, { text: 1 }) + '</div>';
    const hi = histIdx();
    const used = l => l.kind === 'calc' || l.custom || KEY_HIST.has(l.key) || (l.key === 'reOpening') || hi.some(i => Math.abs(num(getP('hist.' + l.key, i))) > 0);
    let rows = '', hidden = 0;
    Object.keys(SECTIONS).forEach(sec => {
      rows += '<tr class="section"><td colspan="' + (hi.length + 1) + '"><span class="sec-t">' + SECTIONS[sec] + '</span>' + addLineButtons(sec) + '</td></tr>';
      lines().filter(l => l.st === sec && l.key !== 'excessSec' && l.key !== 'fundingGap').forEach(l => {
        if (!showAllLines && !used(l)) { hidden++; return; }
        const cls = l.check ? 'check' : l.grand ? 'grand' : l.total ? 'total' : l.sub ? 'sub' : l.kind === 'calc' ? 'calc' : '';
        const label = l.custom
          ? '<span class="custom-line">' + cell('customLines.#' + l.id + '.name', null, l.label, { text: 1, label: 'Line name' }) + '<button class="icon" data-delline="' + l.id + '" title="Remove this line">✕</button></span><small class="added">' + esc(SV.CUSTOM_PLACES[l.custom].title) + (l.signed ? ' · enter with its sign' : '') + '</small>'
          : esc(l.label) + (l.signed ? ' <span title="Enter with its sign">±</span>' : '');
        const cells = hi.map(i => {
          if (l.key === 'reOpening' && i === 0) return '<td class="h">' + cell('hist.reOpening0', null, state.hist.reOpening0, { label: l.label }) + '</td>';
          if (l.kind === 'calc') {
            const v = res.V[l.key][i];
            return '<td class="h' + (l.check && Math.abs(v) > 0.5 ? ' bad' : '') + '">' + (l.check ? (Math.abs(v) > 0.5 ? fmtN(v) : '✓') : fmtN(v)) + '</td>';
          }
          return '<td class="h">' + cell('hist.' + l.key, i, getP('hist.' + l.key, i), { label: l.label + ' ' + res.years[i] }) + '</td>';
        }).join('');
        rows += '<tr class="' + cls + '"><td>' + label + '</td>' + cells + '</tr>';
      });
    });
    const toggle = '<label class="field check" style="padding:0"><input type="checkbox" id="showAllLines"' + (showAllLines ? ' checked' : '') + '>Show all ' + lines().length + ' lines' + (!showAllLines && hidden ? ' <small>(' + hidden + ' unused hidden)</small>' : '') + '</label>';
    const bad = hi.filter(i => Math.abs(res.V.check[i]) > 0.5);
    const status = bad.length
      ? '<div class="callout bad"><b class="i">✕</b><div>The balance sheet does not balance in ' + bad.map(i => res.years[i]).join(', ') + ' (difference shown in the last row). Check the entries or use “Other adjustment to R/E”.</div></div>'
      : '<div class="callout ok"><b class="i">✓</b><div>All historical balance sheets balance.</div></div>';
    return card('Company settings', settings, '', 'How many years of history and forecast to show, and the currency and units you type amounts in.') +
      card('Historical financial statements', status + '<div style="height:10px"></div><div class="table-wrap tall"><table class="fin" id="spreadTable">' + yearHead('Line item (' + unitsTxt() + ')', hi) + '<tbody>' + rows + '</tbody></table></div>', toggle,
        'Type amounts as reported, all as positive numbers. Costs, depreciation, allowances and dividends are subtracted automatically; only lines marked ± take a sign. Press Enter to move down. Grey rows are calculated.');
  }
  /** "+ Add …" buttons shown in a statement section's header row. */
  function addLineButtons(sec) {
    const places = Object.keys(SV.CUSTOM_PLACES).filter(p => SV.CUSTOM_PLACES[p].st === sec);
    if (!places.length) return '';
    const short = { opex: '+ Operating cost', other: '+ Other income / expense', ca: '+ Add line', nca: '+ Add line', cl: '+ Add line', ncl: '+ Add line', eq: '+ Add line' };
    return '<span class="add-lines">' + places.map(p => '<button class="small" data-addline="' + p + '" title="Add your own ' + esc(SV.CUSTOM_PLACES[p].title.toLowerCase()) + ' line">' + short[p] + '</button>').join('') + '</span>';
  }
  const KEY_HIST = new Set(['sales', 'cogs', 'depOpex', 'sga', 'intExisting', 'intIncome', 'currentTax', 'commonDiv', 'stockPrice', 'shares', 'cash', 'ar', 'rm', 'fg',
    'land', 'building', 'machinery', 'accumDep', 'investments', 'stdExisting', 'cpSeniorExisting', 'ap', 'taxPayable', 'accruedExp', 'ltSeniorExisting', 'common', 'legal']);

  // ------------------------------------------------------------ ASSUMPTIONS
  function fmtAvg(m, v) {
    if (!isFinite(v)) return '–';
    if (PCT_METHODS[m]) return v.toFixed(1) + '%';
    if (m.indexOf('days') === 0) return Math.round(v) + 'd';
    return fmtN(v);
  }
  const KEY_DRIVERS = [
    ['sales', 'Sales growth', 'How much revenue grows each year'], ['cogs', 'Cost of goods sold', 'Direct cost of what you sell'],
    ['sga', 'Selling, general & admin costs', 'Overheads'], ['depCogs', 'Depreciation in cost of sales', 'Wear of production assets'],
    ['depOpex', 'Other depreciation', 'Wear of other assets'], ['intIncome', 'Interest earned on securities', 'Return on surplus investments'],
    ['currentTax', 'Income tax rate', 'Tax on profit before tax'], ['commonDiv', 'Dividend payout', 'Share of profit paid to shareholders'],
    ['cash', 'Operating cash balance', 'Cash kept in the business'], ['ar', 'Customer receivables', 'How long customers take to pay'],
    ['rm', 'Raw materials stock', 'Inventory of inputs'], ['wip', 'Work-in-progress stock', 'Partly finished goods'],
    ['fg', 'Finished goods stock', 'Goods ready for sale'], ['otherInv', 'Other inventory', ''], ['ap', 'Supplier payables', 'How long you take to pay suppliers'],
    ['accruedExp', 'Accrued expenses', 'Costs incurred, not yet paid'], ['advPay', 'Advance payments to suppliers', ''], ['otherCA', 'Other current assets', '']
  ];
  function unitOf(m) { return PCT_METHODS[m] ? '%' : m.indexOf('days') === 0 ? 'days' : unitsTxt(); }
  function tabAssumeSimple() {
    const H = res.H, first = res.H;
    const cards = KEY_DRIVERS.map(([key, title, help]) => {
      const l = by()[key], a = state.assume[key] || {}, m = a.method || l.def;
      const hasHist = histIdx().some(i => Math.abs(res.V[key][i]) > 0.5);
      const vals = (a.values || []).slice(0, res.P);
      if (!hasHist && !vals.some(v => v !== '' && v != null && +v !== 0)) return '';
      const same = vals.length && vals.every(v => String(v) === String(vals[0]));
      const avg = SV.histAverage(res, key, m);
      const segs = state.useSegments && (key === 'sales' || key === 'cogs') && res.schedules.sg.any;
      const input = m === 'flat' ? '<span class="dm">Held at last actual value</span>'
        : '<input data-p="assume.' + key + '.values" data-all="1" data-t="n" inputmode="decimal" value="' + esc(same ? disp(vals[0]) : '') + '" placeholder="' + (vals.length ? 'varies' : '—') + '" aria-label="' + esc(title) + '"' + (segs ? ' disabled' : '') + '><span class="u">' + esc(unitOf(m)) + '</span>';
      return '<div class="driver"><div class="dl">' + esc(title) + '</div><div class="dm">' + esc(METHODS[m]) + (help ? ' · ' + esc(help) : '') + (segs ? ' · <b>set on Sales by product</b>' : '') + '</div>' +
        '<div class="di">' + input + '</div>' +
        '<div class="dh"><span>History: ' + fmtAvg(m, avg) + (isFinite(avg) && m !== 'flat' ? ' <button class="link" data-fill="' + key + '">use</button>' : '') + '</span><span title="First forecast year and its growth vs the last actual year">' + res.years[first] + 'E: ' + fmtN(Math.abs(res.V[key][first])) + ' <b>(' + growthTxt(res.V[key][first], res.V[key][first - 1]) + ')</b></span></div></div>';
    }).join('');
    void H;
    return card('Key forecast drivers', '<div class="drivers">' + cards + '</div>', '<button class="small" data-cmd="fillBlanks">Fill empty drivers from history</button>',
      'One value applies to every forecast year. “History” is the average of your actual years; “use” copies it in. To vary a driver by year, or to change how a line is forecast, switch to the detailed view.');
  }
  function tabAssume() {
    const modeBtn = (k, t) => '<button data-amode="' + k + '" aria-pressed="' + (assumeMode === k) + '">' + t + '</button>';
    const switcher = '<div class="row"><div class="seg">' + modeBtn('simple', 'Simple — key drivers') + modeBtn('detailed', 'Detailed — every line, every year') + '</div></div>';
    return switcher + (assumeMode === 'simple' ? tabAssumeSimple() : tabAssumeDetailed());
  }
  function tabAssumeDetailed() {
    const pi = projIdx();
    let rows = '';
    Object.keys(SECTIONS).forEach(sec => {
      const secLines = lines().filter(l => l.st === sec && l.kind === 'in' && l.methods);
      if (!secLines.length) return;
      rows += '<tr class="section"><td colspan="' + (pi.length + 4) + '">' + SECTIONS[sec] + '</td></tr>';
      secLines.forEach(l => {
        const a = state.assume[l.key] || {}, m = a.method || l.def;
        const avg = SV.histAverage(res, l.key, m);
        const segNote = state.useSegments && (l.key === 'sales' || l.key === 'cogs') && res.schedules.sg.any ? ' <span class="hint">(from segments)</span>' : '';
        rows += '<tr><td>' + esc(l.label) + segNote + '</td><td>' + select('assume.' + l.key + '.method', null, m, l.methods.map(x => [x, METHODS[x]]), l.label + ' method') + '</td>' +
          '<td class="avg" title="Historical average / last actual">' + fmtAvg(m, avg) + '</td>' +
          '<td style="white-space:nowrap"><button class="icon" data-fill="' + l.key + '" title="Fill every year with the historical figure"' + (m === 'flat' || !isFinite(avg) ? ' disabled' : '') + '>⇥</button>' +
          '<button class="icon" data-ramp="' + l.key + '" title="Fill as a starting value that changes by a fixed step each year"' + (m === 'flat' ? ' disabled' : '') + '>↗</button></td>' +
          pi.map((i, k) => '<td>' + cell('assume.' + l.key + '.values', k, a.values ? a.values[k] : '', { dis: m === 'flat', label: l.label + ' ' + res.years[i] }) + '</td>').join('') + '</tr>';
        if (showGrowth) rows += '<tr class="growth-row"><td>↳ growth vs prior year</td><td></td><td></td><td></td>' + pi.map(i => '<td>' + growthTxt(res.V[l.key][i], res.V[l.key][i - 1]) + '</td>').join('') + '</tr>';
      });
    });
    const head = '<thead><tr><th>Driver</th><th>Method</th><th>Hist.</th><th></th>' + pi.map(i => '<th>' + yl(i) + '</th>').join('') + '</tr></thead>';
    const tgl = '<label class="field check" style="padding:0"><input type="checkbox" id="showGrowth"' + (showGrowth ? ' checked' : '') + '>Show implied growth</label>';
    return card('All forecast drivers', '<div class="table-wrap tall"><table class="fin" id="assumeTable">' + head + '<tbody>' + rows + '</tbody></table></div>',
      tgl + '<button class="small" data-cmd="fillBlanks">Fill empty drivers from history</button>',
      'Choose how each line is forecast, then enter a value per year. Percentages are typed as numbers (65 = 65%). “Growth %” works on any line: last year × (1 + rate). The grey row under each driver shows the growth it produces. ⇥ copies the historical figure into every year; ↗ fills a start value plus a fixed step per year.');
  }
  /** "+12.0%" growth of a line versus the prior year (sign-aware for expenses). */
  function growthTxt(v, prev) {
    if (!isFinite(v) || !isFinite(prev) || Math.abs(prev) < 0.5) return '–';
    const g = v / prev - 1;
    return Math.abs(g) < 0.0005 ? '0.0%' : (g > 0 ? '+' : '') + (g * 100).toFixed(1) + '%';
  }

  // ------------------------------------------------------------ SEGMENTS
  function tabSegments() {
    const hi = histIdx(), pi = projIdx(), all = allIdx();
    const sg = res.schedules.sg;
    const enabled = (state.segments || []).filter(z => z && z.enabled !== false);
    const blocks = (state.segments || []).map(s => {
      const calc = enabled.indexOf(s) >= 0 ? sg.list[enabled.indexOf(s)] : null;
      const vm = (s.volume && s.volume.method) || 'growth', pm = (s.price && s.price.method) || 'growth';
      const p = 'segments.#' + s.id;
      const histRow = (lbl, key) => '<tr><td>' + lbl + '</td>' + all.map(i => i < res.H ? '<td class="h">' + cell(p + '.' + key, i, (s[key] || [])[i]) + '</td>' :
        '<td>' + (calc ? (key === 'histVolume' ? fmtN(calc.volume[i - res.H]) : calc.price[i - res.H].toFixed(2)) : '') + '</td>').join('') + '</tr>';
      const driverRow = (lbl, key, m) => '<tr><td>' + lbl + ' ' + select(p + '.' + key + '.method', null, m, [['growth', 'Growth %'], ['value', 'Amount']]) + '</td>' +
        hi.map(() => '<td class="h"></td>').join('') + pi.map((i, k) => '<td>' + cell(p + '.' + key + '.values', k, s[key] && s[key].values ? s[key].values[k] : '') + '</td>').join('') + '</tr>';
      const salesRow = '<tr class="total"><td>Net sales</td>' + all.map(i => '<td' + hcls(i) + '>' + fmtN(i < res.H ? num((s.histVolume || [])[i]) * num((s.histPrice || [])[i]) : calc ? calc.sales[i - res.H] : 0) + '</td>').join('') + '</tr>';
      const cogsIn = '<tr><td>COGS % of segment sales</td>' + hi.map(() => '<td class="h"></td>').join('') + pi.map((i, k) => '<td>' + cell(p + '.cogsPct', k, (s.cogsPct || [])[k]) + '</td>').join('') + '</tr>';
      const cogsRow = '<tr class="calc"><td>Cost of goods sold</td>' + hi.map(() => '<td class="h"></td>').join('') + pi.map((i, k) => '<td>' + fmtN(calc ? calc.cogs[k] : 0) + '</td>').join('') + '</tr>';
      return '<div class="tranche"><div class="tranche-h">' + field('Segment name', p + '.name', s.name, { text: 1 }) + field('Include', p + '.enabled', s.enabled !== false, { type: 'check' }) +
        '<button class="small" data-del="segments" data-id="' + s.id + '">Remove</button></div>' +
        '<div class="table-wrap"><table class="fin">' + yearHead('', all) + '<tbody>' + histRow('Unit volume', 'histVolume') + driverRow('Volume driver', 'volume', vm) +
        histRow('Average price', 'histPrice') + driverRow('Price driver', 'price', pm) + salesRow + cogsIn + cogsRow + '</tbody></table></div></div>';
    }).join('');
    const total = sg.list.length ? '<div class="table-wrap"><table class="fin">' + yearHead('All segments', pi) + '<tbody><tr class="total"><td>Net sales</td>' + pi.map((i, k) => '<td>' + fmtN(sg.sales[k]) + '</td>').join('') +
      '</tr><tr><td>Cost of goods sold</td>' + pi.map((i, k) => '<td>' + fmtN(sg.cogs[k]) + '</td>').join('') + '</tr><tr><td>Gross margin</td>' + pi.map((i, k) => '<td>' + pct1(sg.sales[k] ? 1 - sg.cogs[k] / sg.sales[k] : NaN) + '</td>').join('') + '</tr></tbody></table></div>' : '';
    return card('Sales &amp; COGS by segment', '<div class="row" style="margin-bottom:10px">' + field('Use segments for projected net sales and COGS', 'useSegments', state.useSegments, { type: 'check' }) + '</div>' +
      (blocks || '<p class="empty">No segments yet. Add one to project sales as unit volume × average price.</p>') + total,
      '<button class="small" data-add="segments">+ Add segment</button>',
      'Volume and price each grow by a % or are set as an amount per year. When enabled, projected net sales and COGS come from here instead of their drivers.');
  }
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };

  // ------------------------------------------------------------ FIXED ASSETS
  function tabFixed() {
    const pi = projIdx(), fa = res.schedules.fa, V = res.V;
    const inRow = (lbl, path) => '<tr><td>' + lbl + '</td>' + pi.map((i, k) => '<td>' + cell(path, k, getP(path, k), { label: lbl + ' ' + res.years[i] }) + '</td>').join('') + '</tr>';
    const outRow = (lbl, arr, cls) => '<tr class="' + (cls || 'calc') + '"><td>' + lbl + '</td>' + pi.map((i, k) => '<td' + numCls(arr[k]) + '>' + fmtN(arr[k]) + '</td>').join('') + '</tr>';
    const sec = t => '<tr class="section"><td colspan="' + (pi.length + 1) + '">' + t + '</td></tr>';
    const disp3 = (lbl, k) => inRow(lbl + ' — proceeds', 'fixedAssets.disposals.' + k + '.proceeds') + inRow(lbl + ' — gross book value', 'fixedAssets.disposals.' + k + '.gbv') + (k === 'land' ? '' : inRow(lbl + ' — accumulated depreciation', 'fixedAssets.disposals.' + k + '.accDep'));
    const body = sec('Additions (capex)') + inRow('Land', 'fixedAssets.additions.land') + inRow('Building &amp; improvement', 'fixedAssets.additions.building') +
      inRow('Machinery &amp; equipment', 'fixedAssets.additions.machinery') + inRow('Other / CIP', 'fixedAssets.additions.cip') + outRow('Gross additions', fa.grossAdditions, 'total') +
      sec('Dispositions') + disp3('Land', 'land') + disp3('Building', 'building') + disp3('Machinery', 'machinery') + disp3('Other', 'other') +
      sec('PP&amp;E summary') + outRow('BV of dispositions', fa.bvDisposed) + outRow('Net book additions', fa.netBookAdditions) + outRow('Disposition proceeds', fa.proceeds) +
      outRow('Acc. depreciation of dispositions', fa.accDepDisposed) + outRow('Total gain / (loss) on dispositions', fa.gain, 'total') + outRow('Net plant expenditures', fa.netPlantExp, 'total') +
      sec('Resulting balance sheet') + ['land', 'building', 'machinery', 'cip', 'grossPlant', 'accumDep', 'netPPE'].map(k => outRow(by()[k].label, pi.map(i => V[k][i]), by()[k].total || by()[k].sub ? 'total' : 'calc')).join('') +
      outRow('Depreciation charge (COGS + opex)', pi.map(i => -(V.depCogs[i] + V.depOpex[i])));
    return card('Fixed assets projection', '<div class="table-wrap tall"><table class="fin">' + yearHead('(' + unitsTxt() + ')', pi) + '<tbody>' + body + '</tbody></table></div>', '',
      'Each class rolls forward as prior balance + additions − gross book value disposed. Accumulated depreciation = prior + depreciation − accumulated depreciation of disposals. Gain = proceeds − (gross book value − accumulated depreciation).');
  }

  // ------------------------------------------------------------ DEBT
  function tabDebt() {
    const pi = projIdx(), V = res.V, sch = res.schedules;
    const head = yearHead('', pi);
    const inRow = (lbl, path) => '<tr><td>' + lbl + '</td>' + pi.map((i, k) => '<td>' + cell(path, k, getP(path, k), { label: lbl + ' ' + res.years[i] }) + '</td>').join('') + '</tr>';
    const outRow = (lbl, arr, cls) => '<tr class="' + (cls || 'calc') + '"><td>' + lbl + '</td>' + pi.map((i, k) => '<td' + numCls(arr[k]) + '>' + fmtN(arr[k]) + '</td>').join('') + '</tr>';
    const need = '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + outRow('New money need (funding gap)', pi.map(i => V.fundingGap[i]), 'total') +
      outRow('Excess marketable securities', pi.map(i => V.excessSec[i])) + outRow('Total funded debt', pi.map(i => SV.fundedDebt(V, i) - V.fundingGap[i])) +
      outRow('Interest — existing debt & leases', pi.map(i => -V.intExisting[i])) + outRow('Interest — new financing', pi.map(i => -V.intNew[i])) + '</tbody></table></div>';

    const rateRow = arr => '<tr class="rate-row"><td>Interest rate this year</td>' + pi.map((i, k) => '<td>' + pct1(arr[k]) + '</td>').join('') + '</tr>';
    const rateFields = (p, t) => field('Rate %', p + '.rate', t.rate) + field('Rate change per year (pp)', p + '.rateStep', t.rateStep) +
      field('Add interest to principal (PIK)', p + '.pik', t.pik, { type: 'check' });
    const pikRow = r => (r.pik.some(x => x > 0.5) ? outRow('of which added to principal (not paid in cash)', r.pik) : '');
    const ex = (state.debt.existing || []).map((t, n) => {
      const r = sch.ed.tranches[n], p = 'debt.existing.#' + t.id;
      return '<div class="tranche"><div class="tranche-h">' + field('Name', p + '.name', t.name, { text: 1 }) + field('Type', p + '.kind', t.kind, { options: [['senior', 'Senior debt'], ['tax', 'Tax liability']] }) +
        rateFields(p, t) + field('Current portion at ' + res.years[res.H - 1], p + '.cp0', t.cp0) + field('Long-term at ' + res.years[res.H - 1], p + '.lt0', t.lt0) +
        field('Straight-line years', p + '.years', t.years) + '<button class="small" data-amort="' + t.id + '">Apply straight-line</button><button class="small" data-del="debt.existing" data-id="' + t.id + '">Remove</button></div>' +
        '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow('Current portion (due within a year)', p + '.cp') + outRow('Long-term balance', r.lt) + outRow('Repaid in year (prior CP)', r.repaid) +
        rateRow(r.rate) + outRow('Interest', r.interest, 'total') + pikRow(r) + '</tbody></table></div></div>';
    }).join('');

    const lsB = (state.debt.leases || []).map((t, n) => {
      const r = sch.ls.list[n], p = 'debt.leases.#' + t.id;
      return '<div class="tranche"><div class="tranche-h">' + field('Name', p + '.name', t.name, { text: 1 }) + field('Present value at ' + res.years[res.H - 1], p + '.pv0', t.pv0) +
        field('Imputed rate %', p + '.rate', t.rate) + '<button class="small" data-del="debt.leases" data-id="' + t.id + '">Remove</button></div>' +
        '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow('Minimum lease payment', p + '.payment') + inRow('Executory costs', p + '.exec') +
        outRow('Interest', r.interest) + outRow('Principal paid', r.principal) + outRow('Closing PV', r.end, 'total') + outRow('of which current portion', r.cp) + outRow('of which long-term', r.lt) + '</tbody></table></div></div>';
    }).join('');

    const rv = state.debt.revolver || {};
    const revolver = '<div class="tranche"><div class="tranche-h">' + field('Revolver rate %', 'debt.revolver.rate', rv.rate) + field('Rate change per year (pp)', 'debt.revolver.rateStep', rv.rateStep) +
      '<button class="small" data-cmd="revolverToGap" title="Set the revolver balance equal to each year’s new money need">Size to funding gap</button></div>' +
      '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow('Outstanding balance', 'debt.revolver.balance') + rateRow(sch.nf.revolverRate) +
      outRow('Interest', sch.nf.revolver.map((b, k) => b * sch.nf.revolverRate[k]), 'total') + '</tbody></table></div></div>';

    const nd = (state.debt.newDebt || []).map((t, n) => {
      const r = sch.nf.tranches[n], p = 'debt.newDebt.#' + t.id;
      return '<div class="tranche"><div class="tranche-h">' + field('Name', p + '.name', t.name, { text: 1 }) + rateFields(p, t) +
        field('Subordinated', p + '.sub', t.sub, { type: 'check' }) + '<button class="small" data-del="debt.newDebt" data-id="' + t.id + '">Remove</button></div>' +
        '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow('Drawdown', p + '.draw') + inRow('Current portion (due within a year)', p + '.cp') +
        outRow('Long-term balance', r.lt) + rateRow(r.rate) + outRow('Interest', r.interest, 'total') + pikRow(r) + '</tbody></table></div></div>';
    }).join('');

    const histDebt = V.cpSeniorExisting[res.H - 1] + V.ltSeniorExisting[res.H - 1] + V.cpTax[res.H - 1] + V.ltTax[res.H - 1];
    const tranTotal = (state.debt.existing || []).reduce((s, t) => s + num(t.cp0) + num(t.lt0), 0);
    const recon = Math.abs(histDebt - tranTotal) > 0.5 ? '<p class="hint" style="color:var(--bad)">Spread shows ' + fmtN(histDebt) + ' of existing senior debt and tax liabilities at ' + res.years[res.H - 1] + '; tranches below total ' + fmtN(tranTotal) + '.</p>' : '';
    return card('Funding position from the model', need, '', 'The balance sheet balances with a funding-gap plug (liability) or excess marketable securities (asset). Size new financing to close any gap.') +
      card('Existing debt runoff', recon + (ex || '<p class="empty">No existing tranches. Projected existing debt is zero until you add one.</p>'),
        '<button class="small" data-cmd="tranchesFromSpread">Create from last year’s balances</button><button class="small" data-add="debt.existing">+ Add tranche</button>',
        'Long-term balance falls by each year’s current portion; the current portion is repaid the following year. Interest = (current portion + long-term + ½ prior current portion) × rate.') +
      card('Capital leases', lsB || '<p class="empty">No leases.</p>', '<button class="small" data-add="debt.leases">+ Add lease</button>', 'Interest = opening PV × rate; principal = payment − interest − executory costs.') +
      card('Short-term revolver', revolver) +
      card('New term financing', nd || '<p class="empty">No new tranches.</p>', '<button class="small" data-add="debt.newDebt">+ Add tranche</button>', 'Drawdowns add to the long-term balance; the current portion is reclassified each year and repaid the next.');
  }

  // ------------------------------------------------------------ STATEMENTS
  function stmtRows() {
    const out = [];
    const secs = stmt === 'is' ? ['is', 'memo'] : ['ca', 'fa', 'nca', 'cl', 'ncl', 'grey', 'eq'];
    if (stmt === 'cf') {
      CF_ROWS.forEach(r => out.push({ label: r[1], vals: res.cf[r[0]], cls: r[2] || '', check: r[2] === 'check' }));
      return out;
    }
    secs.forEach(sec => {
      out.push({ section: SECTIONS[sec], sec });
      lines().filter(l => l.st === sec).forEach(l => out.push({ label: l.label, vals: res.V[l.key], cls: l.check ? 'check' : l.grand ? 'grand' : l.total ? 'total' : l.sub ? 'sub' : '', check: !!l.check, raw: l.raw, important: l.total || l.grand || l.sub || l.check || !!l.custom }));
    });
    return out;
  }
  function tabStatements() {
    const idx = allIdx();
    const rows = stmtRows().filter(r => r.section || !hideEmpty || r.important || r.vals.some(v => isFinite(v) && Math.abs(v) > 0.5)).map(r => {
      if (r.section) return '<tr class="section"><td colspan="' + (idx.length + 1) + '">' + r.section + (r.sec ? addLineButtons(r.sec) : '') + '</td></tr>';
      return '<tr class="' + r.cls + '"><td>' + esc(r.label) + '</td>' + idx.map(i => {
        const v = r.vals[i];
        if (r.check) return '<td' + (i < res.H ? ' class="h' : ' class="') + (isFinite(v) && Math.abs(v) > 0.5 ? ' bad' : '') + '">' + (!isFinite(v) ? '' : Math.abs(v) > 0.5 ? fmtN(v) : '✓') + '</td>';
        return '<td class="' + (i < res.H ? 'h' : '') + (isFinite(v) && Math.round(v) < 0 ? ' neg' : '') + '">' + (r.raw ? (isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '') : fmtN(v)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    const segBtn = (k, t) => '<button data-stmt="' + k + '" aria-pressed="' + (stmt === k) + '">' + t + '</button>';
    return card('Financial statements', '<div class="table-wrap tall"><table class="fin">' + yearHead('(' + unitsTxt() + ')', idx) + '<tbody>' + rows + '</tbody></table></div>',
      '<div class="seg">' + segBtn('is', 'Income statement') + segBtn('bs', 'Balance sheet') + segBtn('cf', 'Cash flow') + '</div>' +
      '<label class="field check" style="padding:0"><input type="checkbox" id="hideEmpty"' + (hideEmpty ? ' checked' : '') + '>Hide empty rows</label>',
      'Shaded columns are historical (A), the rest projected (E). The cash flow follows the spreading template: NOPAT → COPAT → cash after operations → before long-term uses → before financing → net cash flow.');
  }

  // ------------------------------------------------------------ RATIOS & COVENANTS
  function tabRatios() {
    const idx = allIdx();
    const opts = [];
    RATIO_GROUPS.forEach(g => g[1].forEach(r => opts.push([r[0], g[0] + ' — ' + r[1]])));
    const covRows = (state.covenants || []).map(c => {
      const meta = RATIO_INDEX[c.metric] || {};
      const p = 'covenants.#' + c.id;
      return '<tr><td>' + select(p + '.metric', null, c.metric, opts, 'Metric') + '</td><td>' + select(p + '.op', null, c.op, [['>=', '≥ minimum'], ['<=', '≤ maximum']], 'Test') + '</td>' +
        '<td>' + cell(p + '.threshold', null, c.threshold, { label: 'Threshold' }) + '</td><td class="avg">' + (meta.fmt === 'pct' ? '%' : meta.fmt === 'x' ? 'x' : meta.fmt === 'days' ? 'days' : '') + '</td>' +
        '<td><button class="icon" data-del="covenants" data-id="' + c.id + '" title="Remove">✕</button></td></tr>';
    }).join('');
    const covEditor = '<div class="table-wrap"><table class="fin" style="width:auto"><thead><tr><th>Metric</th><th>Test</th><th>Threshold</th><th></th><th></th></tr></thead><tbody>' + covRows + '</tbody></table></div>';
    const covRes = res.covenants.length ? '<div class="table-wrap"><table class="fin">' + yearHead('Covenant tests', idx) + '<tbody>' + res.covenants.map(c =>
      '<tr><td>' + esc(c.label) + ' ' + c.op + ' ' + fmtR(c.threshold, c.fmt) + '</td>' + idx.map(i => '<td' + hcls(i) + '>' + (c.results[i] === null ? '–' :
        '<span class="' + (c.results[i] ? 'pass-b' : 'fail-b') + '" title="' + fmtR(c.values[i], c.fmt) + '">' + (c.results[i] ? '✓ PASSED' : '✕ FAILED') + '</span>') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '';
    const groups = RATIO_GROUPS.map(g => '<tr class="section"><td colspan="' + (idx.length + 1) + '">' + g[0] + '</td></tr>' + g[1].map(r =>
      '<tr><td>' + esc(r[1]) + '</td>' + idx.map(i => '<td' + hcls(i) + '>' + fmtR(res.ratios[r[0]][i], r[2]) + '</td>').join('') + '</tr>').join('')).join('');
    return card('Covenant tests', (covRows ? covEditor : '<p class="empty">No covenants defined.</p>') + covRes, '<button class="small" data-add="covenants">+ Add covenant</button>',
      'Pick any ratio, a minimum or maximum, and the threshold (percentages as numbers, e.g. 30 for 30%). Results are shown for every year.') +
      card('Fact sheet ratios', '<div class="table-wrap tall"><table class="fin">' + yearHead('Ratio', idx) + '<tbody>' + groups + '</tbody></table></div>');
  }

  // ------------------------------------------------------------ VALUATION
  function tabValuation() {
    const v = state.valuation, d = res.dcf, w = d.waccBuild, b = d.bridge;
    const inputs = '<div class="fields">' +
      field('Risk-free rate %', 'valuation.rf', v.rf) + field('Equity beta', 'valuation.beta', v.beta) + field('Equity risk premium %', 'valuation.erp', v.erp) +
      field('Country risk premium %', 'valuation.crp', v.crp) + field('Size / specific premium %', 'valuation.sizePrem', v.sizePrem) +
      field('Pre-tax cost of debt %', 'valuation.costDebt', v.costDebt) + field('Tax rate %', 'valuation.taxRate', v.taxRate) + field('Target debt / capital %', 'valuation.debtWeight', v.debtWeight) +
      field('Terminal value method', 'valuation.terminal', v.terminal, { options: [['gordon', 'Perpetual growth (Gordon)'], ['exit', 'Exit EV/EBITDA multiple']] }) +
      (v.terminal === 'exit' ? field('Exit EV/EBITDA (x)', 'valuation.exitMultiple', v.exitMultiple) : field('Perpetual growth %', 'valuation.growth', v.growth)) +
      field('Mid-year discounting', 'valuation.midYear', v.midYear, { type: 'check' }) + field('Add investments & LT sister-co. receivables', 'valuation.addInvestments', v.addInvestments, { type: 'check' }) +
      '</div><div class="fields" style="margin-top:12px">' +
      '<div class="field">Cost of equity<div class="calcv">' + pct1(w.ke) + '</div></div><div class="field">After-tax cost of debt<div class="calcv">' + pct1(w.kdAfterTax) + '</div></div>' +
      '<div class="field">WACC<div class="calcv">' + pct1(d.wacc) + '</div></div>' +
      '<div class="field">' + (d.terminal === 'exit' ? 'Implied perpetual growth' : 'Implied exit EV/EBITDA') + '<div class="calcv">' + (d.terminal === 'exit' ? pct1(d.impliedGrowth) : fmtR(d.impliedMultiple, 'x')) + '</div></div></div>';
    const r = d.rows, ks = r.year.map((_, k) => k);
    const row = (lbl, arr, cls, f) => '<tr class="' + (cls || '') + '"><td>' + lbl + '</td>' + ks.map(k => '<td' + numCls(arr[k]) + '>' + (f ? f(arr[k]) : fmtN(arr[k])) + '</td>').join('') + '</tr>';
    const fcffT = '<div class="table-wrap"><table class="fin"><thead><tr><th>(' + esc(unitsTxt()) + ')</th>' + r.year.map(y => '<th>' + y + 'E</th>').join('') + '</tr></thead><tbody>' +
      row('EBIT', r.ebit) + row('− Tax on EBIT', r.taxOnEbit) + row('NOPAT', r.nopat, 'sub') + row('+ Depreciation & amortization', r.da) + row('+ Capex & intangibles (net)', r.capex) +
      row('+ Change in working capital', r.chgWC) + row('Free cash flow to firm', r.fcff, 'total') + row('Discount factor', r.factor, '', x => x.toFixed(4)) + row('Present value', r.pv, 'total') + '</tbody></table></div>';
    const kv = rows => '<div class="kv">' + rows.map(x => '<span' + (x[2] ? ' class="t"' : '') + '>' + x[0] + '</span><span' + (x[2] ? ' class="t"' : '') + '>' + x[1] + '</span>').join('') + '</div>';
    const bridge = kv([
      ['Sum of PV of FCFF', fmtN(d.sumPV)], ['Terminal value (' + r.year[r.year.length - 1] + ')', fmtN(d.tv)], ['PV of terminal value', fmtN(d.pvTV)],
      ['Enterprise value', fmtN(d.ev), 1], ['− Funded debt', fmtN(-b.debt)], ['+ Cash & marketable securities', fmtN(b.cash)], ['− Minority interest', fmtN(-b.minority)],
      ['− Preferred stock', fmtN(-b.pref)], ['+ Investments', fmtN(b.invest)], ['Equity value', fmtN(b.equity), 1], ['÷ Shares outstanding', fmtN(d.shares)],
      ['Value per share', perShare(d.perShare), 1], ['Current share price', isFinite(d.price) ? d.price.toFixed(2) : 'n/a'], ['Upside / (downside)', pct1(d.upside)]
    ]);
    const exit = d.terminal === 'exit';
    const sens = SV.dcfSensitivity(state, res, [-2, -1, 0, 1, 2], exit ? [-2, -1, 0, 1, 2] : [-1, -0.5, 0, 0.5, 1]);
    const base = sens.grid[2][2];
    let maxAbs = 1e-9; sens.grid.forEach(rw => rw.forEach(x => { if (isFinite(x)) maxAbs = Math.max(maxAbs, Math.abs(x - base)); }));
    const pos = cssVar('--pos-wash'), neg = cssVar('--neg-wash');
    const sensT = '<div class="table-wrap"><table class="fin sens"><thead><tr><th>WACC ↓ / ' + (exit ? 'exit multiple' : 'growth') + ' →</th>' +
      sens.term.map(t => '<th>' + (exit ? t.toFixed(1) + 'x' : pct1(t)) + '</th>').join('') + '</tr></thead><tbody>' +
      sens.grid.map((rw, a) => '<tr><th>' + pct1(sens.wacc[a]) + '</th>' + rw.map((x, c) => {
        const dlt = x - base, al = isFinite(dlt) ? Math.min(0.5, Math.abs(dlt) / maxAbs * 0.5) : 0;
        return '<td' + (a === 2 && c === 2 ? ' class="center"' : '') + (isFinite(dlt) && dlt !== 0 ? ' style="background:rgba(' + (dlt > 0 ? pos : neg) + ',' + al.toFixed(3) + ')"' : '') + '>' + (isFinite(x) ? x.toFixed(2) : 'n/a') + '</td>';
      }).join('') + '</tr>').join('') + '</tbody></table></div>';
    return card('WACC &amp; terminal value', inputs, '', 'Cost of equity = risk-free + beta × ERP + country + size premiums. Valuation date: end of ' + d.valuationYear + '. Terminal value is discounted from the end of the final year.') +
      card('Free cash flow to firm', fcffT, '', 'FCFF = EBIT × (1 − tax) + D&A + net capex (incl. disposal proceeds and intangibles) + change in operating working capital. Interest and financing flows are excluded.') +
      '<div class="grid-2">' + card('Enterprise to equity value', bridge) + card('Value per share sensitivity', sensT, '', 'Shading shows the change against the centre cell (current inputs).') + '</div>';
  }

  // ------------------------------------------------------------ page chrome
  const ORDER = ['dashboard', 'spread', 'assume', 'segments', 'fixed', 'debt', 'statements', 'ratios', 'valuation'];
  const PAGES = {
    dashboard: ['', 'Overview', 'A plain-language summary of the plan, the key figures and anything that needs your attention.'],
    spread: ['Step 1 of 5', 'Company & history', 'Set the years and units, then type the company’s actual income statement and balance sheet. Each year must balance before you forecast.'],
    assume: ['Step 2 of 5', 'Forecast assumptions', 'Tell the model how each line should develop: sales growth, costs as a % of sales, how long customers and suppliers take to pay, tax and dividends.'],
    segments: ['Step 3 of 5 · optional', 'Sales by product', 'Build sales as volume × price for each product or segment. Skip this step if you forecast total sales directly.'],
    fixed: ['Step 4 of 5', 'Investment (capex)', 'Planned spending on land, buildings and machinery, and any assets you expect to sell. Depreciation follows automatically.'],
    debt: ['Step 5 of 5', 'Debt & funding', 'Repayment schedules for existing loans, leases and any new financing. The model shows whether the plan needs new money.'],
    statements: ['Results', 'Financial statements', 'The full income statement, balance sheet and cash flow for every year. Nothing to type here.'],
    ratios: ['Results', 'Ratios & covenants', 'Profitability, liquidity and leverage ratios, plus pass/fail tests against your bank covenants.'],
    valuation: ['Results', 'Valuation', 'What the business is worth today, based on the cash it is forecast to generate (discounted cash flow).']
  };
  const TITLES = { dashboard: 'Overview', spread: 'Company & history', assume: 'Forecast assumptions', segments: 'Sales by product', fixed: 'Investment', debt: 'Debt & funding', statements: 'Financial statements', ratios: 'Ratios & covenants', valuation: 'Valuation' };
  function pageHeader() {
    const p = PAGES[tab] || PAGES.dashboard;
    return '<div class="page-h"><div class="t">' + (p[0] ? '<div class="step-tag">' + esc(p[0]) + '</div>' : '') + '<h1>' + esc(p[1]) + '</h1><p>' + esc(p[2]) + '</p></div></div>';
  }
  function pageFooter() {
    const k = ORDER.indexOf(tab), prev = ORDER[k - 1], next = ORDER[k + 1];
    return '<div class="page-f"><div>' + (prev ? '<button data-tab="' + prev + '">← ' + esc(TITLES[prev]) + '</button>' : '') + '</div><div>' +
      (next ? '<button class="primary" data-tab="' + next + '">Next: ' + esc(TITLES[next]) + ' →</button>' : '<button class="primary" data-cmd="pdf">Create PDF report</button>') + '</div></div>';
  }

  // ------------------------------------------------------------ PDF report dialog
  let reportOpts = Object.assign({}, SVReport.DEFAULTS);
  try { Object.assign(reportOpts, JSON.parse(localStorage.getItem('sv:report') || '{}')); } catch (e) { /* ignore */ }
  const SECTIONS_PDF = [['summary', 'Summary & charts'], ['assumptions', 'Forecast assumptions'], ['is', 'Income statement'], ['bs', 'Balance sheet'], ['cf', 'Cash flow'], ['ratios', 'Key ratios & covenants'], ['valuation', 'Valuation (DCF)'], ['glossary', 'Glossary & method notes']];
  function openReportDialog() {
    closeDialog();
    const many = res.N > 13;
    const html = '<div class="dialog-back" id="dlg"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlgT">' +
      '<h2 id="dlgT">Create a PDF report</h2><p class="hint">A print-ready report (A4 landscape) with a written summary, charts, statements and the valuation. In the next window choose <b>Save as PDF</b> as the printer.</p>' +
      '<h3 style="margin:14px 0 4px;font-size:13px">Include</h3><div class="opts">' + SECTIONS_PDF.map(s => '<label><input type="checkbox" data-ro="' + s[0] + '"' + (reportOpts[s[0]] ? ' checked' : '') + '>' + s[1] + '</label>').join('') + '</div>' +
      (many ? '<h3 style="margin:10px 0 4px;font-size:13px">Years in tables</h3><div class="opts"><label><input type="radio" name="ry" value="compact"' + (reportOpts.years !== 'all' ? ' checked' : '') + '>Last 2 actual + all forecast</label><label><input type="radio" name="ry" value="all"' + (reportOpts.years === 'all' ? ' checked' : '') + '>All ' + res.N + ' years</label></div>' : '') +
      '<label class="field" style="margin-top:8px">Prepared by (optional)<input id="roBy" value="' + esc(reportOpts.preparedBy || '') + '" placeholder="Name or team"></label>' +
      '<div class="actions"><button data-close="1">Cancel</button><button class="primary" data-cmd="makePdf">Create PDF</button></div></div></div>';
    document.body.insertAdjacentHTML('beforeend', html);
    $('dlg').addEventListener('click', e => { if (e.target.id === 'dlg') closeDialog(); });
    const first = document.querySelector('#dlg [data-cmd="makePdf"]'); if (first) first.focus();
  }
  function closeDialog() { const d = $('dlg'); if (d) d.remove(); }
  function makePdf() {
    document.querySelectorAll('#dlg [data-ro]').forEach(c => { reportOpts[c.dataset.ro] = c.checked; });
    const y = document.querySelector('#dlg input[name="ry"]:checked'); if (y) reportOpts.years = y.value;
    reportOpts.preparedBy = ($('roBy') || {}).value || '';
    try { localStorage.setItem('sv:report', JSON.stringify(reportOpts)); } catch (e) { /* ignore */ }
    closeDialog();
    SVReport.open(state, res, reportOpts);
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDialog(); });

  // ------------------------------------------------------------ rendering
  const TABS = { dashboard: [tabDashboard, afterDashboard], spread: [tabSpread], assume: [tabAssume], segments: [tabSegments], fixed: [tabFixed], debt: [tabDebt], statements: [tabStatements], ratios: [tabRatios], valuation: [tabValuation] };
  function renderTab() {
    const a = document.activeElement;
    let keep = null;
    if (a && a.dataset && a.dataset.p && view.contains(a) && a.tagName === 'INPUT' && a.type !== 'checkbox') {
      keep = { p: a.dataset.p, i: a.dataset.i, v: a.value, s: a.selectionStart, e: a.selectionEnd };
    }
    const scrolls = Array.from(view.querySelectorAll('.table-wrap')).map(w => [w.scrollLeft, w.scrollTop]);
    const t = TABS[tab] || TABS.dashboard;
    view.innerHTML = pageHeader() + t[0]() + pageFooter();
    $('kpis').hidden = tab === 'dashboard'; // the overview shows the full set of figures itself
    if (t[1]) t[1]();
    view.querySelectorAll('.table-wrap').forEach((w, k) => { if (scrolls[k]) { w.scrollLeft = scrolls[k][0]; w.scrollTop = scrolls[k][1]; } });
    if (keep) {
      const sel = '[data-p="' + CSS.escape(keep.p) + '"]' + (keep.i != null ? '[data-i="' + keep.i + '"]' : ':not([data-i])');
      const el = view.querySelector(sel);
      if (el) { el.value = keep.v; el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.e); } catch (e) { /* ignore */ } }
    }
    document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab ? 'true' : 'false'));
    // phones: the step bar scrolls sideways; keep the current step in view
    const act = document.querySelector('#tabs button[aria-selected="true"]');
    if (act && $('tabs').scrollWidth > $('tabs').clientWidth) {
      const nav = $('tabs');
      nav.scrollTo({ left: act.offsetLeft - (nav.clientWidth - act.offsetWidth) / 2, behavior: 'smooth' });
    }
  }
  // the sticky step bar on phones sits just under the top bar, whose height changes with wrapping and safe areas
  function measureTopbar() { const tb = document.querySelector('.topbar'); if (tb) document.documentElement.style.setProperty('--topbar-h', tb.offsetHeight + 'px'); }
  window.addEventListener('resize', measureTopbar);
  measureTopbar();
  // installable / offline when served over https (GitHub Pages); the desktop shortcut opens file:// and skips this
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ }); });
  }
  function recalc() {
    res = SV.run(state);
    if (document.activeElement !== $('company')) $('company').value = state.meta.company || '';
    renderKPIs();
    renderTab();
  }
  let saveT = null, pending = false;
  function scheduleSave() {
    $('saveStatus').textContent = 'Saving…';
    clearTimeout(saveT);
    saveT = setTimeout(() => { $('saveStatus').textContent = SVStore.save(state) ? 'Saved' : 'Not saved (storage blocked)'; }, 400);
  }
  /** immediate: full recalc + redraw. Otherwise (typing in a cell): recalc and refresh the KPI strip now,
      redraw the tab when the cell is left (Enter / Tab / click elsewhere), so the caret is never disturbed. */
  function changed(immediate) {
    scheduleSave();
    if (immediate) { pending = false; recalc(); return; }
    res = SV.run(state);
    renderKPIs();
    pending = true;
  }
  function flush() { if (pending) { pending = false; setTimeout(renderTab, 0); } }

  // ------------------------------------------------------------ events
  function coerce(el) {
    const t = el.dataset.t;
    if (t === 'b') return el.checked;
    if (t === 's') return el.value;
    return parseNum(el.value);
  }
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'company') { state.meta.company = el.value; scheduleSave(); return; }
    if (!el.dataset || !el.dataset.p || el.tagName === 'SELECT' || el.type === 'checkbox') return;
    if (el.dataset.all) { const v = coerce(el); setP(el.dataset.p, null, new Array(res.P).fill(v)); } // simple view: same value every year
    else setP(el.dataset.p, el.dataset.i != null ? +el.dataset.i : null, coerce(el));
    changed(false);
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'hideEmpty') { hideEmpty = el.checked; renderTab(); return; }
    if (el.id === 'showAllLines') { showAllLines = el.checked; renderTab(); return; }
    if (el.id === 'showGrowth') { showGrowth = el.checked; renderTab(); return; }
    if (el.closest && el.closest('.dialog')) return;
    if (el.id === 'importFile') return;
    if (el.id === 'company') return;
    if (!el.dataset || !el.dataset.p) return;
    if (el.tagName === 'SELECT' || el.type === 'checkbox') {
      setP(el.dataset.p, el.dataset.i != null ? +el.dataset.i : null, coerce(el));
      changed(true);
    } else {
      pending = true; flush(); // cell committed: redraw (focus moves to wherever the user went)
    }
  });
  document.addEventListener('keydown', e => {
    const el = e.target;
    if (e.key !== 'Enter' || !el.classList || !el.classList.contains('cell')) return;
    e.preventDefault();
    const table = el.closest('table'); if (!table) return;
    const td = el.closest('td'), col = Array.prototype.indexOf.call(td.parentNode.children, td);
    let tr = td.parentNode;
    while ((tr = e.shiftKey ? tr.previousElementSibling : tr.nextElementSibling)) {
      const target = tr.children[col] && tr.children[col].querySelector('input.cell:not(:disabled)');
      if (target) { target.focus(); target.select(); break; }
    }
  });

  const P = () => res.P;
  const blankArr = () => new Array(P()).fill('');
  function addItem(list) {
    const id = SVStore.uid('r');
    if (list === 'segments') {
      state.segments.push({ id, name: 'Segment ' + (state.segments.length + 1), enabled: true, histVolume: [], histPrice: [], volume: { method: 'growth', values: blankArr() }, price: { method: 'growth', values: blankArr() }, cogsPct: blankArr() });
    } else if (list === 'debt.existing') {
      state.debt.existing.push({ id, name: 'Tranche ' + (state.debt.existing.length + 1), kind: 'senior', rate: 0, cp0: 0, lt0: 0, years: 5, cp: blankArr() });
    } else if (list === 'debt.leases') {
      state.debt.leases.push({ id, name: 'Lease ' + (state.debt.leases.length + 1), pv0: 0, rate: 0, payment: blankArr(), exec: blankArr() });
    } else if (list === 'debt.newDebt') {
      state.debt.newDebt.push({ id, name: 'New tranche ' + (state.debt.newDebt.length + 1), sub: false, rate: 0, draw: blankArr(), cp: blankArr() });
    } else if (list === 'covenants') {
      state.covenants.push({ id, metric: 'current', op: '>=', threshold: 1 });
    }
    changed(true);
  }
  function listAt(path) { return path.split('.').reduce((o, k) => o[k], state); }

  document.addEventListener('click', e => {
    const menu = document.querySelector('details.menu');
    if (menu && menu.open && !e.target.closest('summary')) menu.open = false;
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; try { localStorage.setItem('sv:tab', tab); } catch (x) { /* ignore */ } renderTab(); window.scrollTo(0, 0); return; }
    if (b.dataset.amode) { assumeMode = b.dataset.amode; try { localStorage.setItem('sv:assumeMode', assumeMode); } catch (x) { /* ignore */ } renderTab(); return; }
    if (b.dataset.close) { closeDialog(); return; }
    if (b.dataset.stmt) { stmt = b.dataset.stmt; renderTab(); return; }
    if (b.dataset.addline) {
      const place = b.dataset.addline, id = SVStore.uid('L');
      (state.customLines = state.customLines || []).push({ id, name: 'New ' + SV.CUSTOM_PLACES[place].title.replace(/\s*\(.*\)$/, '').toLowerCase(), place });
      if (tab !== 'spread') { tab = 'spread'; try { localStorage.setItem('sv:tab', tab); } catch (x) { /* ignore */ } }
      changed(true);
      const inp = view.querySelector('[data-p="customLines.#' + id + '.name"]');
      if (inp) { inp.scrollIntoView({ block: 'center' }); inp.focus(); inp.select(); }
      return;
    }
    if (b.dataset.delline) {
      const id = b.dataset.delline, line = (state.customLines || []).find(c => c.id === id);
      if (!line || !confirm('Remove the line “' + line.name + '” and its numbers?')) return;
      state.customLines = state.customLines.filter(c => c.id !== id);
      delete state.hist['c_' + id]; delete state.assume['c_' + id];
      changed(true); return;
    }
    if (b.dataset.add) { addItem(b.dataset.add); return; }
    if (b.dataset.del) {
      const arr = listAt(b.dataset.del), k = arr.findIndex(x => x.id === b.dataset.id);
      if (k >= 0) arr.splice(k, 1);
      changed(true); return;
    }
    if (b.dataset.fill) {
      const key = b.dataset.fill, a = state.assume[key] || (state.assume[key] = { method: by()[key].def });
      const avg = SV.histAverage(res, key, a.method || by()[key].def);
      if (isFinite(avg)) a.values = new Array(P()).fill(Math.round(avg * 100) / 100);
      changed(true); return;
    }
    if (b.dataset.ramp) {
      const key = b.dataset.ramp, a = state.assume[key] || (state.assume[key] = { method: by()[key].def });
      const m = a.method || by()[key].def, unit = PCT_METHODS[m] ? '%' : m.indexOf('days') === 0 ? ' days' : '';
      const cur0 = a.values && a.values[0] !== '' && a.values[0] != null ? a.values[0] : '';
      const s0 = prompt('Starting value for ' + res.years[res.H] + ' (' + METHODS[m] + ')' + (unit ? ', in' + unit : ''), cur0);
      if (s0 === null) return;
      const st = prompt('Change per year (e.g. 0.5 adds 0.5' + unit + ' every year; use a negative number to step down)', '0');
      if (st === null) return;
      const start = parseNum(s0), step = parseNum(st);
      if (start === '' || step === '') { alert('Please enter numbers for both the starting value and the yearly change.'); return; }
      a.method = m;
      a.values = new Array(P()).fill(0).map((_, k) => Math.round((start + step * k) * 10000) / 10000);
      changed(true); return;
    }
    if (b.dataset.amort) {
      const t = state.debt.existing.find(x => x.id === b.dataset.amort);
      const yrs = Math.max(1, Math.round(num(t.years)) || 5), total = num(t.lt0), each = total / yrs;
      t.cp = new Array(P()).fill(0).map((_, k) => (k < yrs ? Math.round(each) : 0));
      changed(true); return;
    }
    const cmd = b.dataset.cmd;
    if (cmd === 'pdf') { openReportDialog(); return; }
    if (cmd === 'makePdf') { makePdf(); return; }
    if (cmd === 'demo' && confirm('Replace the current model with the fictional demo company?')) { state = SVStore.demo(); changed(true); }
    if (cmd === 'blank' && confirm('Start a new blank model? The current one is replaced (export it first to keep a copy).')) { state = SVStore.blank(); tab = 'spread'; changed(true); }
    if (cmd === 'import') $('importFile').click();
    if (cmd === 'exportJson') SVStore.download(slug() + '.json', JSON.stringify(state, null, 2), 'application/json');
    if (cmd === 'exportCsv') exportCsv();
    if (cmd === 'fillBlanks') {
      lines().filter(l => l.kind === 'in' && l.methods).forEach(l => {
        const a = state.assume[l.key] || (state.assume[l.key] = { method: l.def });
        const m = a.method || l.def;
        const empty = !a.values || a.values.every(x => x === '' || x == null);
        if (m === 'flat' || !empty) return;
        const avg = SV.histAverage(res, l.key, m);
        if (isFinite(avg)) a.values = new Array(P()).fill(Math.round(avg * 100) / 100);
      });
      changed(true);
    }
    if (cmd === 'revolverToGap') {
      const rv = state.debt.revolver || (state.debt.revolver = { rate: 0 });
      // iterate: interest on the revolver itself changes the gap, so converge a few times
      for (let n = 0; n < 40; n++) {
        const r = SV.run(state, { skipValuation: true });
        rv.balance = projIdx().map(i => Math.round(Math.max(0, num((rv.balance || [])[i - r.H]) + r.V.fundingGap[i] - r.V.excessSec[i])));
      }
      changed(true);
    }
    if (cmd === 'tranchesFromSpread') {
      const H = res.H - 1, V = res.V;
      const mk = (kind, name, cp, lt) => ({ id: SVStore.uid('d'), name, kind, rate: 0, cp0: Math.round(cp), lt0: Math.round(lt), years: 5, cp: new Array(P()).fill(0).map((_, k) => (k < 5 ? Math.round(lt / 5) : 0)) });
      const add = [];
      if (V.cpSeniorExisting[H] + V.ltSeniorExisting[H] > 0) add.push(mk('senior', 'Existing senior debt', V.cpSeniorExisting[H], V.ltSeniorExisting[H]));
      if (V.cpTax[H] + V.ltTax[H] > 0) add.push(mk('tax', 'Existing tax liability', V.cpTax[H], V.ltTax[H]));
      if (!add.length) { alert('The last historical year has no senior debt or tax liability balances to run off.'); return; }
      const rateGuess = -V.intExisting[H] / Math.max(1, SV.fundedDebt(V, H));
      add.forEach(t => { t.rate = Math.round(rateGuess * 1000) / 10; });
      state.debt.existing = state.debt.existing.concat(add);
      changed(true);
    }
  });

  $('importFile').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try { state = SVStore.normalise(JSON.parse(rd.result)); changed(true); } catch (err) { alert('That file is not a valid model export: ' + err.message); }
      e.target.value = '';
    };
    rd.readAsText(f);
  });

  function slug() { return (state.meta.company || 'model').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model'; }
  function exportCsv() {
    const q = s => { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const idx = allIdx(), out = [];
    const n = v => (isFinite(v) ? (Math.round(v * 100) / 100).toString() : '');
    out.push(['Line item'].concat(idx.map(yl)).map(q).join(','));
    const block = (title, rows) => { out.push(q(title)); rows.forEach(r => out.push([q(r[0])].concat(idx.map(i => n(r[1][i]))).join(','))); out.push(''); };
    block('INCOME STATEMENT', lines().filter(l => l.st === 'is' || l.st === 'memo').map(l => [l.label, res.V[l.key]]));
    block('BALANCE SHEET', lines().filter(l => ['ca', 'fa', 'nca', 'cl', 'ncl', 'grey', 'eq'].indexOf(l.st) >= 0).map(l => [l.label, res.V[l.key]]));
    block('CASH FLOW', CF_ROWS.map(r => [r[1], res.cf[r[0]]]));
    block('RATIOS', RATIO_GROUPS.reduce((acc, g) => acc.concat(g[1].map(r => [g[0] + ' - ' + r[1], res.ratios[r[0]]])), []));
    const d = res.dcf, pad = a => new Array(res.H).fill(NaN).concat(a);
    block('DCF (projected years)', [['EBIT', pad(d.rows.ebit)], ['Tax on EBIT', pad(d.rows.taxOnEbit)], ['D&A', pad(d.rows.da)], ['Capex (net)', pad(d.rows.capex)], ['Change in working capital', pad(d.rows.chgWC)], ['FCFF', pad(d.rows.fcff)], ['Discount factor', pad(d.rows.factor)], ['PV of FCFF', pad(d.rows.pv)]]);
    [['WACC', d.wacc], ['Terminal value', d.tv], ['PV of terminal value', d.pvTV], ['Enterprise value', d.ev], ['Equity value', d.bridge.equity], ['Value per share', d.perShare]].forEach(r => out.push(q(r[0]) + ',' + n(r[1])));
    SVStore.download(slug() + '-model.csv', out.join('\r\n'), 'text/csv');
  }

  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(renderTab, 150); });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderTab);
  // ------------------------------------------------------------ bridge for the Claude helper (js/assistant.js)
  window.SVApp = {
    state: () => state,
    res: () => res,
    snapshot: () => JSON.stringify(state),
    restore: snap => { state = SVStore.normalise(JSON.parse(snap)); changed(true); },
    commit: () => changed(true),           // after the helper edits state directly
    goTo: page => { if (TABS[page]) { tab = page; try { localStorage.setItem('sv:tab', tab); } catch (e) { /* ignore */ } renderTab(); } },
    pages: () => Object.keys(TABS),
    openPdf: () => openReportDialog(),
    fmtN, pct1
  };

  recalc();
  if (location.hash === '#report') SVReport.open(state, res, Object.assign({}, reportOpts, { noPrint: true })); // headless PDF rendering
})();
