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
  let focusYear = null; // the year the year strip, top figures and cash river show
  try { tab = localStorage.getItem('sv:tab') || 'dashboard'; assumeMode = localStorage.getItem('sv:assumeMode') || 'simple'; focusYear = +localStorage.getItem('sv:focusYear') || null; } catch (e) { /* ignore */ }
  const $ = id => document.getElementById(id);
  const view = $('view');
  // English / Arabic (js/i18n.js): t() translates a label, L(en, ar) picks a sentence built from numbers
  const I18N = window.SVI18n || { t: s => s, L: en => en, isAr: false };
  const t = I18N.t, L = I18N.L;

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
    return '<input class="cell' + (o.text ? ' text' : '') + '"' + (o.text ? ' dir="auto"' : '') + ' data-p="' + path + '"' + (i != null ? ' data-i="' + i + '"' : '') + ' data-t="' + (o.text ? 's' : 'n') + '"' +
      ' value="' + esc(o.text ? (v || '') : disp(v)) + '"' + (o.text ? '' : ' inputmode="decimal"') + (o.dis ? ' disabled' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + ' aria-label="' + esc(o.label || path) + '">';
  };
  const field = (label, path, v, o) => {
    o = o || {};
    if (o.type === 'check') return '<label class="field check"><input type="checkbox" data-p="' + path + '" data-t="b"' + (v ? ' checked' : '') + '>' + esc(label) + '</label>';
    if (o.options) return '<label class="field">' + esc(label) + '<select data-p="' + path + '" data-t="s">' + o.options.map(x => '<option value="' + esc(x[0]) + '"' + (String(v) === String(x[0]) ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select></label>';
    return '<label class="field">' + esc(label) + '<input' + (o.text ? ' dir="auto"' : '') + ' data-p="' + path + '" data-t="' + (o.text ? 's' : 'n') + '" value="' + esc(o.text ? (v || '') : o.plain ? (v == null ? '' : String(v)) : disp(v)) + '"' + (o.text ? '' : ' inputmode="decimal"') + '></label>';
  };
  const select = (path, i, v, options, label) => '<select data-p="' + path + '"' + (i != null ? ' data-i="' + i + '"' : '') + ' data-t="s" aria-label="' + esc(label || path) + '">' +
    options.map(x => '<option value="' + esc(x[0]) + '"' + (String(v) === String(x[0]) ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select>';
  const hcls = i => (i < res.H ? ' class="h"' : '');
  function yearHead(first, idxs, extra) {
    const f = focusIdx();
    return '<thead><tr><th>' + esc(first) + '</th>' + (extra || '') + idxs.map(i => '<th class="' + (i < res.H ? 'h' : '') + (i === f ? ' fy' : '') + '">' + yl(i) + '</th>').join('') + '</tr></thead>';
  }
  const range = (a, b) => { const r = []; for (let i = a; i < b; i++) r.push(i); return r; };
  const projIdx = () => range(res.H, res.N);
  const histIdx = () => range(0, res.H);
  const allIdx = () => range(0, res.N);
  const card = (title, body, extra, hint) => '<article class="card"><header class="card-h"><h2>' + title + '</h2>' + (extra || '') + (hint ? '<p class="hint">' + hint + '</p>' : '') + '</header>' + body + '</article>';
  const unitsTxt = () => ((state.meta.currency || '') + ' ' + (state.meta.units || '')).trim();
  // Simple mode: for small companies and quick analysis. Hides lines and inputs that mainly matter for large or listed companies
  // (they still show when they hold a number, and nothing is deleted). Full mode shows everything.
  const simple = () => state.meta.mode === 'simple';
  const SIMPLE_HIDE = new Set(['rnd', 'otherAmort', 'intIncome', 'gainSale', 'otherAdj', 'stockPrice', 'shares', 'mktSec', 'advPay', 'investments',
    'otherIntang', 'accumAmort', 'netIntang', 'cip', 'taxPayable', 'downPay', 'otherNCL', 'apic']);
  const hasHist = key => histIdx().some(i => Math.abs(num(res.V[key] ? res.V[key][i] : 0)) > 0.5);
  const hasAssume = key => ((state.assume[key] || {}).values || []).some(v => v !== '' && v != null && +v !== 0);
  /** In Simple mode a large-company line is hidden unless it already holds a number. */
  const simpleHidden = key => simple() && SIMPLE_HIDE.has(key) && !hasHist(key) && !hasAssume(key);
  // Items the user removed because they do not apply to this company (state.meta.removed). A removed item stays out of sight
  // on every page unless it still holds a number (e.g. from a schedule), so a total never includes a hidden amount.
  const NO_REMOVE = new Set(['sales', 'cogs', 'cash', 'reOpening']);
  const removedList = () => state.meta.removed || [];
  const isRemoved = key => removedList().indexOf(key) >= 0 && !(res.V[key] || []).some(v => Math.abs(v) > 0.5);
  const canRemove = l => !l.custom && l.kind !== 'calc' && !l.check && !NO_REMOVE.has(l.key);
  function modeSwitch() {
    const b = (k, t, tip) => '<button data-mode="' + k + '" aria-pressed="' + ((state.meta.mode || 'full') === k) + '" title="' + esc(tip) + '">' + t + '</button>';
    return '<div class="seg mode-seg">' + b('simple', L('Simple', 'مبسط'), L('Small companies and quick analysis: fewer lines, one required return, value of the whole business', 'للشركات الصغيرة والتحليل السريع: بنود أقل، عائد مطلوب واحد، قيمة الشركة ككل')) +
      b('full', L('Full', 'كامل'), L('Analysts and larger companies: every line, WACC build-up, leases, covenants, value per share', 'للمحللين والشركات الأكبر: كل البنود، بناء WACC، الإيجارات، التعهدات، القيمة للسهم')) + '</div>';
  }

  // ------------------------------------------------------------ summary bar, sidebar status
  const tileHtml = (t, cls) => '<div class="' + cls + '"><div class="k">' + esc(t[0]) + '</div><div class="v">' + t[1] + '</div><div class="s ' + t[3] + '">' + esc(t[2]) + '</div></div>';
  function renderKPIs() {
    renderYears();
    $('kpis').innerHTML = topTiles().map(t => '<div class="kpi"><div class="k">' + esc(t.k) + '</div><div class="v">' + t.v + '</div>' +
      '<div class="kpi-f"><span class="s ' + (t.cls || '') + '">' + esc(t.s) + '</span>' + (t.spark || '') + '</div></div>').join('');
    $('unitsLabel').textContent = unitsTxt() ? 'Amounts in ' + unitsTxt() : '';
    // sidebar status markers
    const V = res.V, H = res.H, N = res.N;
    const histBad = histIdx().some(i => Math.abs(V.check[i]) > 0.5);
    const gap = projIdx().some(i => V.fundingGap[i] > 0.5);
    const covFail = res.covenants.some(c => projIdx().some(i => c.results[i] === false));
    const assumeEmpty = !Object.keys(state.assume || {}).length;
    const openRisks = SVRisks.all(state, res).filter(r => !r.off && (r.level.k === 'crit' || r.level.k === 'high') && !r.handled).length;
    const st = { risks: openRisks ? ['warn', String(openRisks)] : ['', ''], spread: histBad ? ['bad', '!'] : ['ok', '✓'], assume: assumeEmpty ? ['warn', '•'] : ['ok', '✓'], debt: gap ? ['warn', '!'] : ['ok', '✓'], ratios: covFail ? ['bad', '!'] : ['', ''] };
    document.querySelectorAll('[data-status]').forEach(el => {
      const s = st[el.dataset.status] || ['', ''];
      el.className = 'st ' + s[0]; el.textContent = s[1];
      el.title = { spread: histBad ? 'An actual-year balance sheet does not balance' : 'Actual years balance', assume: assumeEmpty ? 'No drivers yet' : 'Drivers set', debt: gap ? 'The plan has a cash shortfall to finance' : 'No cash shortfall', ratios: covFail ? 'A covenant fails' : '', risks: openRisks ? L(openRisks + ' high or critical risks without a plan', 'مخاطر مرتفعة أو حرجة بلا خطة: ' + openRisks) : '' }[el.dataset.status] || '';
    });
    void N;
  }
  // ------------------------------------------------------------ focus year strip and top figures
  function focusIdx() {
    if (!res) return 0;
    const k = res.years.indexOf(focusYear);
    return k >= 0 ? k : Math.min(res.H, res.N - 1);
  }
  function setFocus(i) {
    i = Math.max(0, Math.min(res.N - 1, i));
    if (i === focusIdx()) return;
    focusYear = res.years[i];
    try { localStorage.setItem('sv:focusYear', focusYear); } catch (e) { /* ignore */ }
    renderKPIs();
    if (tab === 'dashboard' || tab === 'statements' || tab === 'ratios') renderTab();
  }
  function renderYears() {
    const f = focusIdx();
    const yrs = $('years');
    yrs.innerHTML = res.years.map((y, i) => '<button type="button" tabindex="-1" data-fy="' + i + '" class="yr' + (i < res.H ? ' a' : '') + (i === f ? ' on' : '') + '">' +
      String(y).slice(-2) + (i < res.H ? 'A' : 'E') + '</button>').join('') + '<span class="yr-h">Drag to move through the years</span>';
    yrs.setAttribute('aria-valuemin', res.years[0]); yrs.setAttribute('aria-valuemax', res.years[res.N - 1]);
    yrs.setAttribute('aria-valuenow', res.years[f]); yrs.setAttribute('aria-valuetext', yl(f));
    const on = yrs.querySelector('.yr.on');
    if (on && yrs.scrollWidth > yrs.clientWidth && (on.offsetLeft < yrs.scrollLeft || on.offsetLeft + on.offsetWidth > yrs.scrollLeft + yrs.clientWidth)) yrs.scrollLeft = on.offsetLeft - (yrs.clientWidth - on.offsetWidth) / 2;
  }
  function topTiles() {
    const V = res.V, R = res.ratios, d = res.dcf, i = focusIdx(), H = res.H, S = C.spark;
    const ebitda = V.ebit.map((e, k) => e - V.depOpex[k] - V.otherAmort[k]);
    let issues = 0;
    for (let k = 0; k < res.N; k++) { if (Math.abs(V.check[k]) > 0.5) issues++; if (k >= H && Math.abs(res.cf.reconcile[k]) > 0.5) issues++; }
    const covFail = res.covenants.some(c => projIdx().some(k => c.results[k] === false));
    const gap = V.fundingGap[i] > 0.5;
    const g = R.salesGrowth[i];
    return [
      simple() ? { k: L('Business value', 'قيمة الشركة'), v: fmtN(d.bridge.equity), s: L('equity value at ' + d.valuationYear, 'قيمة حقوق الملكية في ' + d.valuationYear) } :
      { k: 'Value per share', v: perShare(d.perShare), s: isFinite(d.upside) ? (d.upside >= 0 ? '▲ ' : '▼ ') + pct1(Math.abs(d.upside)) + ' vs price' : 'add share price & shares', cls: isFinite(d.upside) ? (d.upside >= 0 ? 'good' : 'bad') : '' },
      { k: 'Revenue ' + yl(i), v: fmtN(V.sales[i]), s: isFinite(g) ? (g >= 0 ? '+' : '') + pct1(g) + ' growth' : 'first year', spark: S(V.sales, H) },
      { k: 'EBITDA margin', v: pct1(R.ebitdaPct[i]), s: fmtN(ebitda[i]) + ' EBITDA', spark: S(R.ebitdaPct, H) },
      { k: 'Free cash flow', v: fmtN(res.cf.fcf[i]), s: gap ? 'needs ' + fmtN(V.fundingGap[i]) + ' financing' : 'after capex', cls: gap ? 'bad' : '', spark: S(res.cf.fcf.map(x => (isFinite(x) ? x : NaN)), H) },
      { k: 'Cash cycle', v: isFinite(R.ccc[i]) ? Math.round(R.ccc[i]) + ' days' : 'n/a', s: Math.round(R.arDays[i]) + ' + ' + Math.round(R.invDays[i]) + ' − ' + Math.round(R.apDays[i]) + ' days', spark: S(R.ccc, H) },
      { k: 'Model health', v: issues ? issues + ' issue' + (issues > 1 ? 's' : '') : 'Balanced', s: issues ? 'see the checks on Overview' : covFail ? 'a loan covenant fails' : 'all checks pass', cls: issues || covFail ? 'bad' : 'good' }
    ];
  }
  // drag, tap or use the arrow keys on the year strip
  (function yearStrip() {
    const yrs = $('years');
    let dragging = false;
    const pick = e => { const b = document.elementFromPoint(e.clientX, e.clientY); const y = b && b.closest && b.closest('[data-fy]'); if (y) setFocus(+y.dataset.fy); };
    yrs.addEventListener('pointerdown', e => { dragging = true; try { yrs.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } pick(e); });
    yrs.addEventListener('pointermove', e => { if (dragging) pick(e); });
    ['pointerup', 'pointercancel'].forEach(n => yrs.addEventListener(n, () => { dragging = false; }));
    yrs.addEventListener('keydown', e => {
      const rtl = document.documentElement.dir === 'rtl'; // in Arabic the years run right to left
      const k = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1, ArrowDown: -1, ArrowUp: 1 }[e.key];
      if (k) { e.preventDefault(); setFocus(focusIdx() + k); }
      if (e.key === 'Home') { e.preventDefault(); setFocus(0); }
      if (e.key === 'End') { e.preventDefault(); setFocus(res.N - 1); }
    });
  })();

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
      simple() ? [L('Business value (equity)', 'قيمة الشركة (حقوق الملكية)'), fmtN(d.bridge.equity), L('enterprise value − net debt', 'قيمة المنشأة − صافي الدين'), ''] :
      ['Equity value / share', perShare(d.perShare), isFinite(d.upside) ? (d.upside >= 0 ? '▲ ' : '▼ ') + pct1(Math.abs(d.upside)) + ' vs price ' + (isFinite(d.price) ? d.price.toFixed(2) : 'n/a') : 'add share price & shares', isFinite(d.upside) ? (d.upside >= 0 ? 'good' : 'bad') : ''],
      ['Enterprise value', fmtN(d.ev), 'terminal value ' + pct1(d.tvShare) + ' of EV', ''],
      simple() ? [L('Required return', 'العائد المطلوب'), pct1(d.wacc), L('discount rate used', 'معدل الخصم المستخدم'), ''] : ['WACC', pct1(d.wacc), 'Ke ' + pct1(d.waccBuild.ke) + ' · Kd after tax ' + pct1(d.waccBuild.kdAfterTax), ''],
      ['Revenue CAGR (projected)', pct1(cagr), res.years[H - 1] + '–' + res.years[N - 1], ''],
      ['EBITDA margin ' + res.years[N - 1], pct1(ebitdaM[N - 1]), 'last actual ' + pct1(ebitdaM[H - 1]), ''],
      ['Peak financing needed', fmtN(peakGap), peakGap > 0 ? 'cash shortfall to finance' : 'no cash shortfall', peakGap > 0 ? 'bad' : 'good'],
      ['Loan covenants (forecast)', covTot ? covPass + ' / ' + covTot : '–', covTot ? (covPass === covTot ? 'all tests pass' : (covTot - covPass) + ' test-years fail') : 'none defined', covTot ? (covPass === covTot ? 'good' : 'bad') : ''],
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
      ['− Borrowings (' + d.valuationYear + ')', fmtN(-b.debt)], ['+ Cash & short-term investments', fmtN(b.cash)],
      ['+ Long-term investments', fmtN(b.invest)], ['Equity value', fmtN(b.equity), 1]
    ].concat(simple() ? [] : [
      ['Shares outstanding', fmtN(d.shares)], ['Value per share', perShare(d.perShare), 1], ['Share price (' + d.valuationYear + ')', isFinite(d.price) ? d.price.toFixed(2) : 'n/a'],
      ['Upside / (downside)', pct1(d.upside)]
    ]));
    const V = res.V;
    const checks = [];
    const co = (kind, icon, html) => '<div class="callout ' + kind + '"><b class="i">' + icon + '</b><div>' + html + '</div></div>';
    const badBS = allIdx().filter(i => Math.abs(V.check[i]) > 0.5).map(yl);
    checks.push(badBS.length ? co('bad', '✕', L('Balance sheet does not balance in ' + badBS.join(', ') + '. Go to <button class="link" data-tab="spread">Company &amp; actuals</button> and check the inputs, or use “Other changes in retained earnings”.',
      'الميزانية غير متوازنة في ' + badBS.join('، ') + '. انتقل إلى <button class="link" data-tab="spread">بيانات الشركة والفعلي</button> وراجع المدخلات، أو استخدم «تغيرات أخرى في الأرباح المحتجزة».')) : co('ok', '✓', 'Balance sheet balances in every year.'));
    const badCF = projIdx().filter(i => Math.abs(res.cf.reconcile[i]) > 0.5).map(yl);
    if (badCF.length) checks.push(co('bad', '✕', L('Cash flow does not reconcile in ' + badCF.join(', ') + '.', 'التدفق النقدي غير مطابق في ' + badCF.join('، ') + '.')));
    const gapYears = projIdx().filter(i => V.fundingGap[i] > 0.5);
    checks.push(gapYears.length ? co('warn', '!', L('The plan has a cash shortfall in ' + gapYears.map(yl).join(', ') + ' (peak ' + fmtN(Math.max.apply(null, gapYears.map(i => V.fundingGap[i]))) + '). Add a loan or size the credit line under <button class="link" data-tab="debt">Loans &amp; financing</button>.',
      'في الخطة عجز نقدي في ' + gapYears.map(yl).join('، ') + ' (الذروة ' + fmtN(Math.max.apply(null, gapYears.map(i => V.fundingGap[i]))) + '). أضف قرضًا أو حدّد حجم خط الائتمان في <button class="link" data-tab="debt">القروض والتمويل</button>.')) : co('ok', '✓', 'No cash shortfall: surplus cash builds up as short-term investments.'));
    const bigRisks = SVRisks.all(state, res).filter(r => !r.off && (r.level.k === 'crit' || r.level.k === 'high'));
    const openRisks = bigRisks.filter(r => !r.handled);
    if (bigRisks.length) checks.push(co(openRisks.length ? 'warn' : 'ok', openRisks.length ? '!' : '✓', L(bigRisks.length + ' high or critical risk' + (bigRisks.length > 1 ? 's' : '') + (openRisks.length ? ', ' + openRisks.length + ' without a plan yet' : ', all with a plan') + '. See <button class="link" data-tab="risks">Risks</button>.',
      'عدد المخاطر المرتفعة أو الحرجة: ' + bigRisks.length + (openRisks.length ? '، منها ' + openRisks.length + ' بلا خطة بعد' : '، ولكلها خطة') + '. راجع <button class="link" data-tab="risks">المخاطر</button>.')));
    res.covenants.forEach(c => {
      const fails = projIdx().filter(i => c.results[i] === false).map(yl);
      checks.push(co(fails.length ? 'bad' : 'ok', fails.length ? '✕' : '✓', esc(t(c.label)) + ' ' + (c.op === '<=' ? '≤' : '≥') + ' ' + fmtR(c.threshold, c.fmt) + (fails.length ? L(' fails in ' + fails.join(', '), ' لا يتحقق في ' + fails.join('، ')) : L(' passes in every forecast year', ' يتحقق في كل سنة متوقعة'))));
    });
    const story = SVReport.story(state, res).map(p => '<p class="story">' + p + '</p>').join('');
    const fi = focusIdx();
    return card('Where the money goes · ' + yl(fi), '<div class="chart river-wrap" id="chRiver"></div>',
        '<div class="legend"><span><i style="background:var(--river-in)"></i>Revenue</span><span><i style="background:var(--river-cost)"></i>Costs</span><span><i style="background:var(--river-cash)"></i>Cash</span><span><i style="background:var(--river-use)"></i>Uses of cash</span></div>',
        'Follow each year’s revenue through costs to the cash that is left. Move the year strip above to see another year. Hover a stream for its value.') +
      card('What the model says', '<div class="stack">' + story + '</div>', '<button class="small" data-cmd="pdf">Create PDF report</button>') +
      card('Valuation &amp; checks', '<div class="tiles">' + allTiles().map(t => tileHtml(t, 'tile')).join('') + '</div>') +
      '<div class="grid-2">' +
      '<div class="span-2">' + card('Revenue, EBITDA and net profit', '<div class="chart" id="chRev"></div>', '<div class="legend" id="lgRev"></div>', 'Lighter bars are actual years; the rest are forecasts. Tap or hover for values.') + '</div>' +
      card('Free cash flow to firm (forecast)', '<div class="chart" id="chFcff"></div>', '', 'Cash the business generates after tax and investment, before financing. This is what the valuation discounts.') +
      card('Valuation summary', val, '', 'DCF at end of ' + d.valuationYear + ', ' + (d.terminal === 'exit' ? 'exit multiple ' + d.exitMultiple.toFixed(1) + 'x EBITDA' : 'long-term growth ' + pct1(d.g)) + (d.midYear ? ', mid-year discounting' : '') + '.') +
      '<div class="span-2">' + card('Checks &amp; loan covenants', '<div class="stack">' + checks.join('') + '</div>') + '</div>' +
      '</div>';
  }
  function riverData(i) {
    const V = res.V, cf = res.cf;
    const rev = Math.max(0, V.sales[i]), cogs = Math.max(0, -V.cogs[i]);
    const ebitda = V.ebit[i] - V.depOpex[i] - V.otherAmort[i];
    const opex = Math.max(0, rev - cogs - Math.max(0, ebitda));
    const flows1 = [{ name: 'Cost of sales', value: cogs, kind: 'cost' }, { name: 'Operating costs', value: opex, kind: 'cost' }];
    const d = { revenue: rev, flows1, uses: [] };
    if (ebitda <= 0.5) { d.note = t('Operating loss: costs exceed revenue before depreciation'); return d; }
    flows1.push({ name: 'EBITDA', value: ebitda, kind: 'cash' });
    if (i === 0) { d.note = t('Cash uses start from the second year'); return d; }
    const tax = Math.max(0, -V.currentTax[i]);
    const fin = Math.max(0, -(V.npbt[i] - V.ebit[i]));
    const inv = Math.max(0, -(cf.capex[i] + cf.chgIntang[i]));
    const wc = Math.max(0, -cf.chgWC[i]);
    const fcf = cf.fcf[i];
    const uses = [{ name: 'Tax', value: tax, kind: 'use' }, { name: 'Interest & other', value: fin, kind: 'use' }, { name: 'Investment', value: inv, kind: 'use' }, { name: 'Working capital', value: wc, kind: 'use' }];
    if (fcf > 0.5) uses.push({ name: 'Free cash flow', value: fcf, kind: 'cash' });
    else d.note = L('Cash shortfall ' + fmtN(fcf) + ' — uses exceed EBITDA', 'عجز نقدي ' + fmtN(fcf) + ' — الاستخدامات تتجاوز EBITDA');
    d.uses = uses.filter(u => u.value > 0.5);
    return d;
  }
  function afterDashboard() {
    const V = res.V, idx = allIdx();
    C.cashRiver($('chRiver'), riverData(focusIdx()), x => (Math.abs(x) >= 1e6 ? (x / 1e6).toFixed(1) + 'm' : Math.abs(x) >= 1e3 ? Math.round(x / 1e3) + 'k' : String(Math.round(x))));
    const c1 = cssVar('--series-1'), c2 = cssVar('--series-2'), c3 = cssVar('--series-3');
    const ebitda = idx.map(i => V.ebit[i] - V.depOpex[i] - V.otherAmort[i]);
    $('lgRev').innerHTML = [['Revenue', c1], ['EBITDA', c2], ['Net profit', c3]].map(x => '<span><i style="background:' + x[1] + '"></i>' + x[0] + '</span>').join('');
    C.groupedBars($('chRev'), idx.map(i => String(res.years[i])), [
      { name: 'Revenue', values: idx.map(i => V.sales[i]), color: c1 },
      { name: 'EBITDA', values: ebitda, color: c2 },
      { name: 'Net profit', values: idx.map(i => V.npaui[i]), color: c3 }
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
      field('First actual year', 'meta.firstYear', m.firstYear, { plain: 1 }) + field('Actual years (1–10)', 'meta.histYears', m.histYears) + field('Forecast years (1–15)', 'meta.projYears', m.projYears) +
      field('Currency', 'meta.currency', m.currency, { text: 1 }) + field('Units', 'meta.units', m.units, { text: 1 }) +
      field(L('Industry', 'النشاط'), 'meta.industry', m.industry || '', { options: SVRisks.INDUSTRIES() }) + field(L('Company size', 'حجم الشركة'), 'meta.size', m.size || 'auto', { options: SVRisks.SIZES() }) + '</div>';
    const hi = histIdx();
    const used = l => simpleHidden(l.key) || isRemoved(l.key) ? false : l.kind === 'calc' || l.custom || KEY_HIST.has(l.key) || (l.key === 'reOpening') || hi.some(i => Math.abs(num(getP('hist.' + l.key, i))) > 0);
    let rows = '', hidden = 0;
    Object.keys(SECTIONS).forEach(sec => {
      const secL = lines().filter(l => l.st === sec && l.key !== 'excessSec' && l.key !== 'fundingGap' && !isRemoved(l.key));
      if (!showAllLines && !secL.some(used)) { hidden += secL.length; return; } // e.g. share data in Simple mode
      rows += '<tr class="section"><td colspan="' + (hi.length + 1) + '"><span class="sec-t">' + SECTIONS[sec] + '</span>' + addLineButtons(sec) + '</td></tr>';
      secL.forEach(l => {
        if (!showAllLines && !used(l)) { hidden++; return; }
        const cls = l.check ? 'check' : l.grand ? 'grand' : l.total ? 'total' : l.sub ? 'sub' : l.kind === 'calc' ? 'calc' : '';
        const label = l.custom
          ? '<span class="custom-line">' + cell('customLines.#' + l.id + '.name', null, l.label, { text: 1, label: 'Line name' }) + '<button class="icon" data-delline="' + l.id + '" title="Remove this line">✕</button></span><small class="added">' + esc(SV.CUSTOM_PLACES[l.custom].title) + (l.signed ? ' · enter with its sign' : '') + '</small>'
          : canRemove(l) ? '<span class="custom-line"><span>' + esc(l.label) + '</span>' + (l.signed ? ' <span title="Enter with its sign">±</span>' : '') +
              '<button class="icon rm-line" data-rmline="' + l.key + '" title="' + esc(L('Remove this item (not used by this company)', 'حذف هذا البند (لا يخص هذه الشركة)')) + '" aria-label="' + esc(L('Remove', 'حذف') + ' ' + l.label) + '">✕</button></span>'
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
      ? '<div class="callout bad"><b class="i">✕</b><div>' + L('The balance sheet does not balance in ' + bad.map(i => res.years[i]).join(', ') + ' (difference shown in the last row). Check the entries or use “Other changes in retained earnings”.',
        'الميزانية غير متوازنة في ' + bad.map(i => res.years[i]).join('، ') + ' (الفرق ظاهر في الصف الأخير). راجع القيود أو استخدم «تغيرات أخرى في الأرباح المحتجزة».') + '</div></div>'
      : '<div class="callout ok"><b class="i">✓</b><div>All actual-year balance sheets balance.</div></div>';
    return card('Company settings', settings, modeSwitch(), L('How many years of history and forecast to show, and the currency and units you type amounts in. Simple mode is for small companies and quick analysis; Full mode is for analysts and larger companies.',
      'عدد سنوات الفعلي والتوقعات، والعملة والوحدات التي تكتب بها المبالغ. الوضع المبسط للشركات الصغيرة والتحليل السريع؛ والوضع الكامل للمحللين والشركات الأكبر.')) +
      card('Actual financial statements', status + '<div style="height:10px"></div><div class="table-wrap tall"><table class="fin" id="spreadTable">' + yearHead('Line item (' + unitsTxt() + ')', hi) + '<tbody>' + rows + '</tbody></table></div>' + removedBar(), toggle,
        'Type amounts as reported, all as positive numbers. Costs, depreciation and dividends are subtracted automatically; only lines marked ± take a sign. Press Enter to move down. Grey rows are calculated. ✕ removes an item the company does not have.');
  }
  /** List of removed items, each with a button to bring it back. */
  function removedBar() {
    const keys = removedList().filter(k => by()[k]);
    if (!keys.length) return '';
    return '<div class="removed-bar"><span class="dm">' + L('Removed items (' + keys.length + '):', 'البنود المحذوفة (' + keys.length + '):') + '</span>' +
      keys.map(k => '<button class="small" data-restoreline="' + k + '" title="' + esc(L('Bring this item back', 'إعادة هذا البند')) + '"><span aria-hidden="true">↺ </span><span>' + esc(by()[k].label) + '</span></button>').join('') +
      (keys.length > 1 ? '<button class="small" data-restoreline="*">' + L('Restore all', 'إعادة الكل') + '</button>' : '') + '</div>';
  }
  /** "+ Add …" buttons shown in a statement section's header row. */
  function addLineButtons(sec) {
    const places = Object.keys(SV.CUSTOM_PLACES).filter(p => SV.CUSTOM_PLACES[p].st === sec);
    if (!places.length) return '';
    const short = { opex: '+ Operating cost', other: '+ Other income / expense', ca: '+ Add line', nca: '+ Add line', cl: '+ Add line', ncl: '+ Add line', eq: '+ Add line' };
    return '<span class="add-lines">' + places.map(p => '<button class="small" data-addline="' + p + '" title="Add your own ' + esc(SV.CUSTOM_PLACES[p].title.toLowerCase()) + ' line">' + short[p] + '</button>').join('') + '</span>';
  }
  const KEY_HIST = new Set(['sales', 'cogs', 'sga', 'depOpex', 'interest', 'currentTax', 'commonDiv', 'stockPrice', 'shares', 'cash', 'ar', 'inventory',
    'land', 'building', 'machinery', 'accumDep', 'debtCurrent', 'ap', 'taxPayable', 'accruedExp', 'debtNonCurrent', 'common', 'otherReserves']);

  // ------------------------------------------------------------ ASSUMPTIONS
  function fmtAvg(m, v) {
    if (!isFinite(v)) return '–';
    if (PCT_METHODS[m]) return v.toFixed(1) + '%';
    if (m.indexOf('days') === 0) return Math.round(v) + 'd';
    return fmtN(v);
  }
  const KEY_DRIVERS = [
    ['sales', 'Revenue growth', 'How much revenue grows each year'], ['cogs', 'Cost of sales', 'Direct cost of what you sell'],
    ['sga', 'Selling, general & admin costs', 'Overheads'], ['depOpex', 'Depreciation', 'Wear of property, plant & equipment'],
    ['intIncome', 'Interest earned on investments', 'Return on surplus cash'],
    ['currentTax', 'Income tax rate', 'Tax on profit before tax'], ['commonDiv', 'Dividend payout', 'Share of profit paid to shareholders'],
    ['cash', 'Operating cash balance', 'Cash kept in the business'], ['ar', 'Customer receivables', 'How long customers take to pay'],
    ['inventory', 'Inventory', 'How long stock is held before it is sold'], ['ap', 'Supplier payables', 'How long you take to pay suppliers'],
    ['accruedExp', 'Accrued expenses', 'Costs incurred, not yet paid'], ['advPay', 'Advance payments to suppliers', ''], ['otherCA', 'Other current assets', '']
  ];
  function unitOf(m) { return PCT_METHODS[m] ? '%' : m.indexOf('days') === 0 ? 'days' : unitsTxt(); }
  function tabAssumeSimple() {
    const H = res.H, first = res.H;
    const cards = KEY_DRIVERS.filter(x => !simpleHidden(x[0]) && !isRemoved(x[0])).map(([key, title, help]) => {
      const l = by()[key], a = state.assume[key] || {}, m = a.method || l.def;
      const hasHist = histIdx().some(i => Math.abs(res.V[key][i]) > 0.5);
      const vals = (a.values || []).slice(0, res.P);
      if (!hasHist && !vals.some(v => v !== '' && v != null && +v !== 0)) return '';
      const same = vals.length && vals.every(v => String(v) === String(vals[0]));
      const avg = SV.histAverage(res, key, m);
      const segs = state.useSegments && (key === 'sales' || key === 'cogs') && res.schedules.sg.any;
      const input = m === 'flat' ? '<span class="dm">Held at last actual value</span>'
        : '<input data-p="assume.' + key + '.values" data-all="1" data-t="n" inputmode="decimal" value="' + esc(same ? disp(vals[0]) : '') + '" placeholder="' + (vals.length ? 'varies' : '—') + '" aria-label="' + esc(title) + '"' + (segs ? ' disabled' : '') + '><span class="u">' + esc(unitOf(m)) + '</span>';
      return '<div class="driver"><div class="dl">' + esc(title) + '</div><div class="dm">' + esc(METHODS[m]) + (help ? ' · ' + esc(help) : '') + (segs ? ' · <b>set on Revenue by product</b>' : '') + '</div>' +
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
    return switcher + (assumeMode === 'simple' ? tabAssumeSimple() : tabAssumeDetailed()) + taxLossCard();
  }
  /** Tax losses carried forward: used against later taxable profit when tax is a % of profit before tax. */
  function taxLossCard() {
    const pi = projIdx(), tl = res.schedules.tl, m = (state.assume.currentTax || {}).method || by().currentTax.def;
    const used = tl.opening.some(v => v > 0.5) || tl.added.some(v => v > 0.5);
    const row = (lbl, a, cls) => '<tr class="' + (cls || 'calc') + '"><td>' + lbl + '</td>' + pi.map((i, k) => '<td' + numCls(a[k]) + '>' + fmtN(a[k]) + '</td>').join('') + '</tr>';
    const inp = '<div class="tranche-h"><label class="field">' + L('Tax losses carried forward at end of ' + res.years[res.H - 1], 'الخسائر الضريبية المرحّلة في نهاية ' + res.years[res.H - 1]) +
      '<input data-p="meta.taxLoss0" data-t="n" inputmode="decimal" value="' + esc(disp(state.meta.taxLoss0)) + '" placeholder="0"></label></div>';
    const tbl = used ? '<div class="table-wrap"><table class="fin">' + yearHead('', pi) + '<tbody>' + row(L('Losses at start of year', 'الخسائر في بداية السنة'), tl.opening) +
      row(L('+ Loss made this year', '+ خسارة السنة'), tl.added) + row(L('− Used against profit', '− المستخدم مقابل الربح'), tl.used) + row(L('Losses at end of year', 'الخسائر في نهاية السنة'), tl.closing, 'total') + '</tbody></table></div>' : '';
    return card(L('Tax losses', 'الخسائر الضريبية'), inp + tbl, '', m === 'taxRate'
      ? L('A loss year pays no tax and its loss is carried forward; later profits are taxed only after the losses are used up. The valuation applies the same rule to operating profit.', 'سنة الخسارة لا تدفع ضريبة وتُرحَّل خسارتها؛ ولا تُفرض الضريبة على الأرباح اللاحقة إلا بعد استنفاد الخسائر. ويطبّق التقييم القاعدة نفسها على الربح التشغيلي.')
      : L('Losses are only used when income tax is forecast as a tax rate % of profit before tax.', 'لا تُستخدم الخسائر إلا عند توقع ضريبة الدخل كنسبة % من الربح قبل الضريبة.'));
  }
  function tabAssumeDetailed() {
    const pi = projIdx();
    let rows = '';
    Object.keys(SECTIONS).forEach(sec => {
      const secLines = lines().filter(l => l.st === sec && l.kind === 'in' && l.methods && !simpleHidden(l.key) && !isRemoved(l.key));
      if (!secLines.length) return;
      rows += '<tr class="section"><td colspan="' + (pi.length + 4) + '">' + SECTIONS[sec] + '</td></tr>';
      secLines.forEach(l => {
        const a = state.assume[l.key] || {}, m = a.method || l.def;
        const avg = SV.histAverage(res, l.key, m);
        const segNote = state.useSegments && (l.key === 'sales' || l.key === 'cogs') && res.schedules.sg.any ? ' <span class="hint">(from products)</span>' : '';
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
    if (v !== 0 && Math.sign(v) !== Math.sign(prev)) return '–'; // e.g. a loss turning into a profit: a % change is not meaningful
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
      const salesRow = '<tr class="total"><td>Revenue</td>' + all.map(i => '<td' + hcls(i) + '>' + fmtN(i < res.H ? num((s.histVolume || [])[i]) * num((s.histPrice || [])[i]) : calc ? calc.sales[i - res.H] : 0) + '</td>').join('') + '</tr>';
      const cogsIn = '<tr><td>Cost of sales % of product revenue</td>' + hi.map(() => '<td class="h"></td>').join('') + pi.map((i, k) => '<td>' + cell(p + '.cogsPct', k, (s.cogsPct || [])[k]) + '</td>').join('') + '</tr>';
      const cogsRow = '<tr class="calc"><td>Cost of sales</td>' + hi.map(() => '<td class="h"></td>').join('') + pi.map((i, k) => '<td>' + fmtN(calc ? calc.cogs[k] : 0) + '</td>').join('') + '</tr>';
      return '<div class="tranche"><div class="tranche-h">' + field('Product name', p + '.name', s.name, { text: 1 }) + field('Include', p + '.enabled', s.enabled !== false, { type: 'check' }) +
        '<button class="small" data-del="segments" data-id="' + s.id + '">Remove</button></div>' +
        '<div class="table-wrap"><table class="fin">' + yearHead('', all) + '<tbody>' + histRow('Unit volume', 'histVolume') + driverRow('Volume driver', 'volume', vm) +
        histRow('Average price', 'histPrice') + driverRow('Price driver', 'price', pm) + salesRow + cogsIn + cogsRow + '</tbody></table></div></div>';
    }).join('');
    const total = sg.list.length ? '<div class="table-wrap"><table class="fin">' + yearHead('All products', pi) + '<tbody><tr class="total"><td>Revenue</td>' + pi.map((i, k) => '<td>' + fmtN(sg.sales[k]) + '</td>').join('') +
      '</tr><tr><td>Cost of sales</td>' + pi.map((i, k) => '<td>' + fmtN(sg.cogs[k]) + '</td>').join('') + '</tr><tr><td>Gross margin</td>' + pi.map((i, k) => '<td>' + pct1(sg.sales[k] ? 1 - sg.cogs[k] / sg.sales[k] : NaN) + '</td>').join('') + '</tr></tbody></table></div>' : '';
    return card('Revenue &amp; cost of sales by product', '<div class="row" style="margin-bottom:10px">' + field('Use products for forecast revenue and cost of sales', 'useSegments', state.useSegments, { type: 'check' }) + '</div>' +
      (blocks || '<p class="empty">No products yet. Add one to forecast revenue as unit volume × average price.</p>') + total,
      '<button class="small" data-add="segments">+ Add product</button>',
      'Volume and price each grow by a % or are set as an amount per year. When switched on, forecast revenue and cost of sales come from here instead of their drivers.');
  }
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };

  // ------------------------------------------------------------ FIXED ASSETS
  function tabFixed() {
    const pi = projIdx(), fa = res.schedules.fa, V = res.V;
    const inRow = (lbl, path) => '<tr><td>' + lbl + '</td>' + pi.map((i, k) => '<td>' + cell(path, k, getP(path, k), { label: lbl + ' ' + res.years[i] }) + '</td>').join('') + '</tr>';
    const outRow = (lbl, arr, cls) => '<tr class="' + (cls || 'calc') + '"><td>' + lbl + '</td>' + pi.map((i, k) => '<td' + numCls(arr[k]) + '>' + fmtN(arr[k]) + '</td>').join('') + '</tr>';
    const sec = t => '<tr class="section"><td colspan="' + (pi.length + 1) + '">' + t + '</td></tr>';
    const disp3 = (lbl, k) => inRow(lbl + ' — proceeds', 'fixedAssets.disposals.' + k + '.proceeds') + inRow(lbl + ' — gross book value', 'fixedAssets.disposals.' + k + '.gbv') + (k === 'land' ? '' : inRow(lbl + ' — accumulated depreciation', 'fixedAssets.disposals.' + k + '.accDep'));
    const anySold = fa.proceeds.some(x => x) || fa.bvDisposed.some(x => x);
    const lite = simple() && !anySold; // Simple mode: purchases only, no asset sales
    const body = sec('Additions (capex)') + inRow('Land', 'fixedAssets.additions.land') + inRow('Building &amp; improvement', 'fixedAssets.additions.building') +
      inRow('Machinery &amp; equipment', 'fixedAssets.additions.machinery') + (lite && !fa.addCip.some(x => x) ? '' : inRow('Other / CIP', 'fixedAssets.additions.cip')) + outRow('Gross additions', fa.grossAdditions, 'total') +
      (lite ? '' : sec('Disposals (assets sold)') + disp3('Land', 'land') + disp3('Building', 'building') + disp3('Machinery', 'machinery') + disp3('Other', 'other') +
      sec('PP&amp;E summary') + outRow('Book value of disposals', fa.bvDisposed) + outRow('Net book additions', fa.netBookAdditions) + outRow('Disposal proceeds', fa.proceeds) +
      outRow('Acc. depreciation of disposals', fa.accDepDisposed) + outRow('Gain / (loss) on disposals', fa.gain, 'total') + outRow('Net capex (additions − proceeds)', fa.netPlantExp, 'total')) +
      sec('Resulting balance sheet') + ['land', 'building', 'machinery', 'cip', 'grossPlant', 'accumDep', 'netPPE'].map(k => outRow(by()[k].label, pi.map(i => V[k][i]), by()[k].total || by()[k].sub ? 'total' : 'calc')).join('') +
      outRow('Depreciation charge', pi.map(i => -V.depOpex[i]));
    return card('Capital expenditure (capex)', '<div class="table-wrap tall"><table class="fin">' + yearHead('(' + unitsTxt() + ')', pi) + '<tbody>' + body + '</tbody></table></div>', '',
      'Each class rolls forward as prior balance + additions − gross book value disposed. Accumulated depreciation = prior + depreciation − accumulated depreciation of disposals. Gain = proceeds − (gross book value − accumulated depreciation).');
  }

  // ------------------------------------------------------------ DEBT
  function tabDebt() {
    const pi = projIdx(), V = res.V, sch = res.schedules;
    const head = yearHead('', pi);
    const inRow = (lbl, path) => '<tr><td>' + lbl + '</td>' + pi.map((i, k) => '<td>' + cell(path, k, getP(path, k), { label: lbl + ' ' + res.years[i] }) + '</td>').join('') + '</tr>';
    const outRow = (lbl, arr, cls) => '<tr class="' + (cls || 'calc') + '"><td>' + lbl + '</td>' + pi.map((i, k) => '<td' + numCls(arr[k]) + '>' + fmtN(arr[k]) + '</td>').join('') + '</tr>';
    const need = '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + outRow('Financing needed (cash shortfall)', pi.map(i => V.fundingGap[i]), 'total') +
      outRow('Surplus cash invested', pi.map(i => V.excessSec[i])) + outRow('Total borrowings', pi.map(i => SV.fundedDebt(V, i) - V.fundingGap[i])) +
      outRow('Interest on financing needed', sch.gap.interest) + outRow('Interest earned on surplus cash', sch.gap.income) +
      outRow('Finance costs (interest)', pi.map(i => -V.interest[i])) + '</tbody></table></div>';
    const dv = state.debt, rateIn = (path, val, ph, lbl) => '<label class="field">' + lbl + '<input data-p="' + path + '" data-t="n" inputmode="decimal" value="' + esc(disp(val)) + '" placeholder="' + esc(ph) + '"></label>';
    const gapRates = '<div class="tranche-h">' +
      rateIn('debt.gapRate', dv.gapRate, pct1(sch.gap.gapRate[0]), L('Interest rate on financing needed %', 'سعر الفائدة على التمويل المطلوب %')) +
      rateIn('debt.surplusRate', dv.surplusRate, pct1(sch.gap.surplusRate[0]), L('Interest earned on surplus cash %', 'الفائدة المكتسبة على فائض النقد %')) + '</div>';

    const rateRow = arr => '<tr class="rate-row"><td>Interest rate this year</td>' + pi.map((i, k) => '<td>' + pct1(arr[k]) + '</td>').join('') + '</tr>';
    const rateFields = (p, t) => field('Rate %', p + '.rate', t.rate) + (simple() && !num(t.rateStep) && !t.pik ? '' : field('Rate change per year (pp)', p + '.rateStep', t.rateStep) +
      field('Add interest to principal (PIK)', p + '.pik', t.pik, { type: 'check' }));
    const pikRow = r => (r.pik.some(x => x > 0.5) ? outRow('of which added to principal (not paid in cash)', r.pik) : '');
    const ex = (state.debt.existing || []).map((t, n) => {
      const r = sch.ed.tranches[n], p = 'debt.existing.#' + t.id;
      return '<div class="tranche"><div class="tranche-h">' + field('Name', p + '.name', t.name, { text: 1 }) +
        rateFields(p, t) + field('Current portion at ' + res.years[res.H - 1], p + '.cp0', t.cp0) + field('Long-term at ' + res.years[res.H - 1], p + '.lt0', t.lt0) +
        field('Straight-line years', p + '.years', t.years) + '<button class="small" data-amort="' + t.id + '">Apply straight-line</button><button class="small" data-del="debt.existing" data-id="' + t.id + '">Remove</button></div>' +
        '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow('Current portion (due within a year)', p + '.cp') + outRow('Long-term balance', r.lt) + outRow('Repaid in year (prior CP)', r.repaid) +
        rateRow(r.rate) + outRow('Interest', r.interest, 'total') + pikRow(r) + '</tbody></table></div></div>';
    }).join('');

    const lsB = (state.debt.leases || []).map((t, n) => {
      const r = sch.ls.list[n], p = 'debt.leases.#' + t.id;
      return '<div class="tranche"><div class="tranche-h">' + field('Name', p + '.name', t.name, { text: 1 }) + field('Present value at ' + res.years[res.H - 1], p + '.pv0', t.pv0) +
        field('Discount rate %', p + '.rate', t.rate) + '<button class="small" data-del="debt.leases" data-id="' + t.id + '">Remove</button></div>' +
        '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow('Lease payment', p + '.payment') + inRow('Service costs included in payment', p + '.exec') +
        outRow('Interest', r.interest) + outRow('Principal paid', r.principal) + outRow('Closing lease liability', r.end, 'total') + outRow('of which current portion', r.cp) + outRow('of which long-term', r.lt) + '</tbody></table></div></div>';
    }).join('');

    const rv = state.debt.revolver || {};
    const revolver = '<div class="tranche"><div class="tranche-h">' + field('Credit line rate %', 'debt.revolver.rate', rv.rate) + field('Rate change per year (pp)', 'debt.revolver.rateStep', rv.rateStep) +
      '<button class="small" data-cmd="revolverToGap" title="Set the credit line balance to cover each year’s cash shortfall">Size to cash shortfall</button></div>' +
      '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow('Outstanding balance', 'debt.revolver.balance') + rateRow(sch.nf.revolverRate) +
      outRow('Interest', sch.nf.revolver.map((b, k) => b * sch.nf.revolverRate[k]), 'total') + '</tbody></table></div></div>';

    const nd = (state.debt.newDebt || []).map((t, n) => {
      const r = sch.nf.tranches[n], p = 'debt.newDebt.#' + t.id;
      return '<div class="tranche"><div class="tranche-h">' + field('Name', p + '.name', t.name, { text: 1 }) + rateFields(p, t) +
        '<button class="small" data-del="debt.newDebt" data-id="' + t.id + '">Remove</button></div>' +
        '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow('Drawdown', p + '.draw') + inRow('Current portion (due within a year)', p + '.cp') +
        outRow('Long-term balance', r.lt) + rateRow(r.rate) + outRow('Interest', r.interest, 'total') + pikRow(r) + '</tbody></table></div></div>';
    }).join('');

    const histDebt = V.debtCurrent[res.H - 1] + V.debtNonCurrent[res.H - 1];
    // borrowings on the last balance sheet = existing loans + lease liabilities
    const tranTotal = (state.debt.existing || []).reduce((s, t) => s + num(t.cp0) + num(t.lt0), 0) + (state.debt.leases || []).reduce((s, t) => s + num(t.pv0), 0);
    const recon = Math.abs(histDebt - tranTotal) > 0.5 ? '<p class="hint" style="color:var(--bad)">' + L('The ' + res.years[res.H - 1] + ' balance sheet shows ' + fmtN(histDebt) + ' of borrowings; the loans and leases on this page total ' + fmtN(tranTotal) + '.',
      'تُظهر ميزانية ' + res.years[res.H - 1] + ' قروضًا بقيمة ' + fmtN(histDebt) + '؛ بينما يبلغ إجمالي القروض والإيجارات في هذه الصفحة ' + fmtN(tranTotal) + '.') + '</p>' : '';
    return card('Funding position from the model', gapRates + need, '', L('Each forecast year balances through a cash shortfall (financing needed) or surplus cash (invested short-term). Add a loan or credit line to close any shortfall. Interest is charged or earned on the balance at the start of each year; leave a rate empty to use the suggested one (cost of debt, and the yield on short-term investments).',
      'تتوازن كل سنة متوقعة إما بعجز نقدي (تمويل مطلوب) أو بفائض نقدي (مستثمر قصير الأجل). أضف قرضًا أو خط ائتمان لسد أي عجز. تُحتسب الفائدة على الرصيد في بداية كل سنة؛ اترك السعر فارغًا لاستخدام السعر المقترح (تكلفة الدين، وعائد الاستثمارات قصيرة الأجل).')) +
      card('Existing loans', recon + (ex || '<p class="empty">No existing loans. Forecast borrowings are zero until you add one.</p>'),
        '<button class="small" data-cmd="tranchesFromSpread">Create from last year’s balances</button><button class="small" data-add="debt.existing">+ Add loan</button>',
        'Long-term balance falls by each year’s current portion; the current portion is repaid the following year. Interest = (current portion + long-term + ½ prior current portion) × rate.') +
      (simple() && !lsB ? '' : card('Leases (IFRS 16)', lsB || '<p class="empty">No leases.</p>', '<button class="small" data-add="debt.leases">+ Add lease</button>', 'Interest = opening lease liability × rate; principal = payment − interest − service costs.')) +
      card('Credit line (overdraft / revolver)', revolver) +
      card('New loans', nd || '<p class="empty">No new loans.</p>', '<button class="small" data-add="debt.newDebt">+ Add loan</button>', 'Drawdowns add to the long-term balance; the current portion is reclassified each year and repaid the next.');
  }

  // ------------------------------------------------------------ STATEMENTS
  function stmtRows() {
    const out = [];
    const secs = stmt === 'is' ? ['is', 'memo'] : ['ca', 'fa', 'nca', 'cl', 'ncl', 'eq'];
    if (stmt === 'cf') {
      const CF_SEC = { op: 'Operating activities', inv: 'Investing activities', fin: 'Financing activities' };
      let last = null;
      CF_ROWS.forEach(r => {
        if (r[3] && r[3] !== last) out.push({ section: CF_SEC[r[3]] });
        last = r[3] || last;
        out.push({ label: r[1], vals: res.cf[r[0]], cls: r[2] === 'memo' ? 'sub' : r[2] || '', check: r[2] === 'check', important: !!r[2] });
      });
      return out;
    }
    secs.forEach(sec => {
      out.push({ section: SECTIONS[sec], sec });
      lines().filter(l => l.st === sec && !isRemoved(l.key)).forEach(l => out.push({ label: l.label, vals: res.V[l.key], cls: l.check ? 'check' : l.grand ? 'grand' : l.total ? 'total' : l.sub ? 'sub' : '', check: !!l.check, raw: l.raw, important: l.total || l.grand || l.sub || l.check || !!l.custom }));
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
      'Shaded columns are actual years (A), the rest forecast (E). The cash flow uses the standard indirect method: operating, investing and financing activities.');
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
    const groups = RATIO_GROUPS.map(g => '<tr class="section"><td colspan="' + (idx.length + 1) + '">' + g[0] + '</td></tr>' + g[1].filter(r => !(simple() && (r[0] === 'eps' || r[0] === 'roce'))).map(r =>
      '<tr><td>' + esc(r[1]) + '</td>' + idx.map(i => '<td' + hcls(i) + '>' + fmtR(res.ratios[r[0]][i], r[2]) + '</td>').join('') + '</tr>').join('')).join('');
    return card('Key performance indicators', '<div class="table-wrap tall"><table class="fin">' + yearHead('KPI', idx) + '<tbody>' + groups + '</tbody></table></div>') +
      (simple() && !covRows ? '' : card('Loan covenants (optional)', (covRows ? covEditor : '<p class="empty">No covenants. Add one if a lender sets minimum or maximum ratios.</p>') + covRes, '<button class="small" data-add="covenants">+ Add covenant</button>',
      'Pick any KPI, a minimum or maximum, and the threshold (percentages as numbers, e.g. 30 for 30%). Results are shown for every year.'));
  }

  // ------------------------------------------------------------ VALUATION
  function tabValuation() {
    if (simple()) return tabValuationSimple();
    const v = state.valuation, d = res.dcf, w = d.waccBuild, b = d.bridge;
    const inputs = '<div class="fields">' +
      field('Risk-free rate %', 'valuation.rf', v.rf) + field('Equity beta', 'valuation.beta', v.beta) + field('Equity risk premium %', 'valuation.erp', v.erp) +
      field('Country risk premium %', 'valuation.crp', v.crp) + field('Size / specific premium %', 'valuation.sizePrem', v.sizePrem) +
      field('Pre-tax cost of debt %', 'valuation.costDebt', v.costDebt) + field('Tax rate %', 'valuation.taxRate', v.taxRate) + field('Target debt / capital %', 'valuation.debtWeight', v.debtWeight) +
      field('Terminal value method', 'valuation.terminal', v.terminal, { options: [['gordon', 'Perpetual growth (Gordon)'], ['exit', 'Exit EV/EBITDA multiple']] }) +
      (v.terminal === 'exit' ? field('Exit EV/EBITDA (x)', 'valuation.exitMultiple', v.exitMultiple) : field('Perpetual growth %', 'valuation.growth', v.growth)) +
      field('Mid-year discounting', 'valuation.midYear', v.midYear, { type: 'check' }) + field('Add long-term investments to equity value', 'valuation.addInvestments', v.addInvestments, { type: 'check' }) +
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
      ['Enterprise value', fmtN(d.ev), 1], ['− Borrowings', fmtN(-b.debt)], ['+ Cash & short-term investments', fmtN(b.cash)],
      ['+ Long-term investments', fmtN(b.invest)], ['Equity value', fmtN(b.equity), 1], ['÷ Shares outstanding', fmtN(d.shares)],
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
    return card('WACC &amp; terminal value', inputs, '', 'Cost of equity = risk-free + beta × ERP + country + size premiums. Valuation date: end of ' + d.valuationYear + '. ' + (d.midYear && d.terminal !== 'exit' ? 'Cash flows are discounted mid-year, and the terminal value with them (half a year before the end of the final year).' : 'Terminal value is discounted from the end of the final year.')) +
      card('Free cash flow to firm', fcffT, '', 'FCFF = EBIT × (1 − tax) + D&A + net capex (incl. disposal proceeds and intangibles) + change in operating working capital. Interest and financing flows are excluded.') +
      '<div class="grid-2">' + card('Enterprise to equity value', bridge) + card('Value per share sensitivity', sensT, '', 'Shading shows the change against the centre cell (current inputs).') + '</div>';
  }

  /** Simple-mode valuation: one required return, value of the whole business (no shares, beta or premiums). */
  function tabValuationSimple() {
    const v = state.valuation, d = res.dcf, b = d.bridge, r = d.rows, ks = r.year.map((_, k) => k);
    const auto = SV.wacc(v).wacc;
    const inputs = '<div class="fields">' +
      '<label class="field">' + L('Required return % a year', 'العائد المطلوب % سنويًا') + '<input data-p="valuation.simpleRate" data-t="n" inputmode="decimal" value="' + esc(disp(v.simpleRate)) + '" placeholder="' + esc(L('e.g. ', 'مثال: ') + (auto * 100).toFixed(1)) + '"></label>' +
      field(L('Terminal value method', 'طريقة القيمة النهائية'), 'valuation.terminal', v.terminal, { options: [['gordon', L('Grows for ever at a steady rate', 'نمو ثابت إلى الأبد')], ['exit', L('Sold at a multiple of EBITDA', 'بيع بمضاعف EBITDA')]] }) +
      (v.terminal === 'exit' ? field(L('Exit EV/EBITDA (x)', 'مضاعف الخروج EV/EBITDA'), 'valuation.exitMultiple', v.exitMultiple) : field(L('Long-term growth %', 'النمو طويل الأجل %'), 'valuation.growth', v.growth)) +
      field(L('Tax rate %', 'نسبة الضريبة %'), 'valuation.taxRate', v.taxRate) + '</div>';
    const row = (lbl, arr, cls, f) => '<tr class="' + (cls || '') + '"><td>' + lbl + '</td>' + ks.map(k => '<td' + numCls(arr[k]) + '>' + (f ? f(arr[k]) : fmtN(arr[k])) + '</td>').join('') + '</tr>';
    const fcffT = '<div class="table-wrap"><table class="fin"><thead><tr><th>(' + esc(unitsTxt()) + ')</th>' + r.year.map(y => '<th>' + y + 'E</th>').join('') + '</tr></thead><tbody>' +
      row('Operating profit (EBIT)', r.ebit) + row('− Tax on EBIT', r.taxOnEbit) + row('+ Depreciation & amortization', r.da) + row('+ Capex & intangibles (net)', r.capex) +
      row('+ Change in working capital', r.chgWC) + row('Free cash flow to firm', r.fcff, 'total') + row('Present value', r.pv, 'total') + '</tbody></table></div>';
    const kv = rows => '<div class="kv">' + rows.map(x => '<span' + (x[2] ? ' class="t"' : '') + '>' + x[0] + '</span><span' + (x[2] ? ' class="t"' : '') + '>' + x[1] + '</span>').join('') + '</div>';
    const bridge = kv([['Sum of PV of FCFF', fmtN(d.sumPV)], ['PV of terminal value', fmtN(d.pvTV)], ['Enterprise value', fmtN(d.ev), 1], ['− Borrowings', fmtN(-b.debt)],
      ['+ Cash & short-term investments', fmtN(b.cash)], ['+ Long-term investments', fmtN(b.invest)], [L('Business value (equity)', 'قيمة الشركة (حقوق الملكية)'), fmtN(b.equity), 1]]);
    const exit = d.terminal === 'exit';
    const sens = SV.dcfSensitivity(state, res, [-2, -1, 0, 1, 2], exit ? [-2, -1, 0, 1, 2] : [-1, -0.5, 0, 0.5, 1]);
    const sensT = '<div class="table-wrap"><table class="fin sens"><thead><tr><th>' + L('Return ↓ / ', 'العائد ↓ / ') + (exit ? L('exit multiple', 'مضاعف الخروج') : L('growth', 'النمو')) + ' →</th>' +
      sens.term.map(t => '<th>' + (exit ? t.toFixed(1) + 'x' : pct1(t)) + '</th>').join('') + '</tr></thead><tbody>' +
      sens.grid.map((rw, a) => '<tr><th>' + pct1(sens.wacc[a]) + '</th>' + rw.map((x, c) => '<td' + (a === 2 && c === 2 ? ' class="center"' : '') + '>' + fmtN(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    return card(L('Required return', 'العائد المطلوب'), inputs, '', L('The yearly return an owner or buyer wants for the risk of this business. It is usually well above the bank deposit rate. Empty = the WACC from Full mode (' + pct1(auto) + '). Value date: end of ' + d.valuationYear + '.',
        'العائد السنوي الذي يطلبه المالك أو المشتري مقابل مخاطر هذه الشركة، وعادةً ما يكون أعلى بكثير من سعر فائدة الودائع. إذا تُرك فارغًا يُستخدم WACC من الوضع الكامل (' + pct1(auto) + '). تاريخ التقييم: نهاية ' + d.valuationYear + '.')) +
      card('Free cash flow to firm', fcffT, '', L('Cash the business generates after tax and investment, before loans. Each year is discounted at the required return.', 'النقد الذي تولده الشركة بعد الضريبة والاستثمار وقبل القروض. يُخصم كل عام بالعائد المطلوب.')) +
      '<div class="grid-2">' + card(L('What the business is worth', 'كم تساوي الشركة'), bridge) + card(L('Business value sensitivity', 'حساسية قيمة الشركة'), sensT, '', L('Business value for other required returns and growth rates. The centre cell is your current inputs.', 'قيمة الشركة عند معدلات عائد ونمو أخرى. الخلية الوسطى هي مدخلاتك الحالية.')) + '</div>';
  }

  // ------------------------------------------------------------ RISKS (js/risks.js finds them; the user plans the response)
  let showHiddenRisks = false;
  const bigAmt = x => (x >= 1e9 ? (x / 1e9).toFixed(2) + L(' bn', ' مليار') : x >= 1e6 ? (x / 1e6).toFixed(1) + L(' m', ' مليون') : x >= 1e3 ? (x / 1e3).toFixed(1) + L(' k', ' ألف') : String(Math.round(x)));
  function riskPath(r, f) { return r.auto ? 'riskResp.' + r.key + '.' + f : 'risks.#' + r.id + '.' + f; }
  function scoreSel(r, f, labels) {
    return '<select data-p="' + riskPath(r, f) + '" data-t="n" aria-label="' + esc(f === 'like' ? L('Likelihood', 'الاحتمال') : L('Impact', 'الأثر')) + '">' +
      labels.map((t, k) => '<option value="' + (k + 1) + '"' + (r[f] === k + 1 ? ' selected' : '') + '>' + (k + 1) + ' · ' + esc(t) + '</option>').join('') + '</select>';
  }
  function riskBlock(r) {
    const R = SVRisks, CATS = R.CATS();
    const box = (f, title, help) => '<label class="rk-box rk-' + f + '"><span class="rk-bt">' + title + '</span><small>' + help + '</small>' +
      '<textarea dir="auto" rows="3" data-p="' + riskPath(r, f) + '" data-t="s" placeholder="' + esc(r.sug[f] ? L('Suggestion: ', 'مقترح: ') + r.sug[f] : L('Type your plan…', 'اكتب خطتك…')) + '" aria-label="' + esc(title + ' — ' + r.title) + '">' + esc(r[f]) + '</textarea></label>';
    const title = r.auto ? '<b class="rk-t">' + esc(r.title) + '</b>'
      : '<input class="rk-ti" dir="auto" data-p="' + riskPath(r, 'title') + '" data-t="s" value="' + esc(r.title) + '" placeholder="' + esc(L('Describe the risk', 'صف الخطر')) + '" aria-label="' + esc(L('Risk', 'الخطر')) + '">';
    const cat = r.auto ? '<span class="chip">' + esc(CATS[r.cat] || r.cat) + '</span>'
      : '<select data-p="' + riskPath(r, 'cat') + '" data-t="s" aria-label="' + esc(L('Type of risk', 'نوع الخطر')) + '">' + Object.keys(CATS).map(k => '<option value="' + k + '"' + (r.cat === k ? ' selected' : '') + '>' + esc(CATS[k]) + '</option>').join('') + '</select>';
    return '<div class="risk lv-' + r.level.k + (r.off ? ' off' : '') + '">' +
      '<div class="rk-h"><span class="rk-lv">' + esc(r.level.t) + ' · ' + r.score + '</span>' + title + cat + '<span class="rk-src">' + esc(r.sourceText) + '</span></div>' +
      (r.why ? '<p class="rk-why">' + esc(r.why) + '</p>' : '') +
      '<div class="rk-s"><label>' + L('Likelihood', 'الاحتمال') + scoreSel(r, 'like', SVRisks.LIKE()) + '</label><label>' + L('Impact', 'الأثر') + scoreSel(r, 'impact', SVRisks.IMPACT()) + '</label>' +
      '<label>' + L('Owner', 'المسؤول') + '<input dir="auto" data-p="' + riskPath(r, 'owner') + '" data-t="s" value="' + esc(r.owner) + '" placeholder="' + esc(L('Who acts on it', 'من يتولى المتابعة')) + '"></label></div>' +
      (r.off ? '' : '<div class="rk-r">' + box('avoid', L('Avoid', 'التجنب'), L('remove the cause or stop the activity', 'إزالة السبب أو إيقاف النشاط')) +
        box('transfer', L('Transfer', 'النقل'), L('pass it to others: insurance, contracts, factoring, partners', 'تحميله على الغير: تأمين، عقود، تخصيم، شركاء')) +
        box('hedge', L('Hedge', 'التحوط'), L('offset or limit it: forwards, swaps, fixed prices, buffers', 'تعويضه أو الحد منه: عقود آجلة، مبادلات، أسعار ثابتة، احتياطيات')) + '</div>') +
      '<div class="rk-a">' + (r.auto && !r.off && (r.sug.avoid || r.sug.transfer || r.sug.hedge) ? '<button class="small" data-riskfill="' + esc(r.key) + '">' + L('Use the suggestions', 'استخدام المقترحات') + '</button>' : '') +
      (r.auto ? '<button class="small" data-riskoff="' + esc(r.key) + '">' + (r.off ? L('Show again', 'إظهار مجددًا') : L('Not relevant — hide', 'غير مهم — إخفاء')) + '</button>'
        : '<button class="small" data-riskdel="' + esc(r.id) + '">' + L('Remove', 'حذف') + '</button>') + '</div></div>';
  }
  function tabRisks() {
    const R = SVRisks, all = R.all(state, res), sz = R.sizeOf(state, res), ind = state.meta.industry || '';
    const shown = all.filter(r => !r.off), hidden = all.filter(r => r.off);
    const count = k => shown.filter(r => r.level.k === k).length;
    const planned = shown.filter(r => r.handled).length;
    const profile = '<div class="fields">' + field(L('Industry', 'النشاط'), 'meta.industry', ind, { options: R.INDUSTRIES() }) +
      field(L('Company size', 'حجم الشركة'), 'meta.size', state.meta.size || 'auto', { options: R.SIZES() }) + '</div>' +
      '<p class="hint" style="margin-top:8px">' + L('Size used: ', 'الحجم المستخدم: ') + '<b>' + esc(R.SIZE_NAME(sz.key)) + '</b>' +
      (sz.isAuto ? L(' — from last actual revenue of ', ' — من آخر إيرادات فعلية بقيمة ') + esc(cur()) + ' ' + bigAmt(sz.revenue) : '') + '.</p>' +
      (ind ? '' : '<div class="callout warn"><b class="i">!</b><div>' + L('Choose the industry to add the risks typical for your kind of business.', 'اختر النشاط لإضافة المخاطر الشائعة في نوع عملك.') + '</div></div>');
    const tiles = [[L('Critical', 'حرج'), count('crit'), 'crit'], [L('High', 'مرتفع'), count('high'), 'high'], [L('Medium', 'متوسط'), count('med'), 'med'], [L('Low', 'منخفض'), count('low'), 'low'],
      [L('With a plan', 'لها خطة'), planned + ' / ' + shown.length, planned === shown.length && shown.length ? 'good' : '']];
    const tileRow = '<div class="rk-tiles">' + tiles.map(t => '<div class="rk-tile ' + t[2] + '"><div class="k">' + esc(t[0]) + '</div><div class="v">' + t[1] + '</div></div>').join('') + '</div>';
    // risk map: likelihood (rows, high at the top) × impact (columns)
    let map = '<div class="rk-map" role="table" aria-label="' + esc(L('Risk map', 'خريطة المخاطر')) + '"><div class="rk-yl">' + L('Likelihood', 'الاحتمال') + '</div>';
    for (let li = 5; li >= 1; li--) {
      map += '<div class="rk-rl">' + li + '</div>';
      for (let im = 1; im <= 5; im++) {
        const here = shown.filter(r => r.like === li && r.impact === im);
        map += '<div class="rk-c lv-' + R.level(li * im).k + '" title="' + esc(here.map(r => r.title).join('\n')) + '">' + (here.length || '') + '</div>';
      }
    }
    map += '<div></div><div></div>' + [1, 2, 3, 4, 5].map(k => '<div class="rk-cl">' + k + '</div>').join('') + '<div class="rk-xl">' + L('Impact', 'الأثر') + '</div></div>';
    const register = shown.map(riskBlock).join('') || '<p class="empty">' + L('No risks found.', 'لم يتم العثور على مخاطر.') + '</p>';
    const hid = hidden.length ? '<label class="field check" style="padding:0;margin-top:10px"><input type="checkbox" id="showHiddenRisks"' + (showHiddenRisks ? ' checked' : '') + '>' +
      L('Show hidden risks', 'إظهار المخاطر المخفية') + ' (' + hidden.length + ')</label>' + (showHiddenRisks ? hidden.map(riskBlock).join('') : '') : '';
    return '<div class="grid-2">' + card(L('Company profile', 'ملف الشركة'), profile, '', L('Risks come from your numbers, your industry and your company size. Change these to update them.', 'تأتي المخاطر من أرقامك ونشاطك وحجم شركتك. غيّر هذه البيانات لتحديثها.')) +
      card(L('Risk map', 'خريطة المخاطر'), tileRow + map, '', L('Score = likelihood × impact (1–25). Critical 16+, high 10–15, medium 5–9, low 1–4. Hover a cell to see its risks.', 'الدرجة = الاحتمال × الأثر (1–25). حرج 16+، مرتفع 10–15، متوسط 5–9، منخفض 1–4. مرّر المؤشر على الخلية لعرض مخاطرها.')) + '</div>' +
      card(L('Risk register', 'سجل المخاطر'), register + hid, '<button class="small" data-riskadd="1">' + L('+ Add your own risk', '+ إضافة خطر خاص بك') + '</button>',
        L('Highest scores first. For each risk type how you will avoid it, transfer it to someone else, or hedge it. Grey text shows a suggestion — “Use the suggestions” copies it in for you to edit. You can change the likelihood and impact.',
          'الأعلى درجة أولًا. اكتب لكل خطر كيف ستتجنبه أو تنقله إلى طرف آخر أو تتحوط منه. النص الرمادي مقترح — «استخدام المقترحات» ينسخه لتعدّله. يمكنك تغيير الاحتمال والأثر.'));
  }

  // ------------------------------------------------------------ page chrome
  const ORDER = ['dashboard', 'spread', 'assume', 'segments', 'fixed', 'debt', 'statements', 'ratios', 'valuation', 'risks'];
  const PAGES = {
    dashboard: ['', 'Overview', 'A plain-language summary of the plan, the key figures and anything that needs your attention.'],
    spread: ['Step 1 of 5', 'Company & actuals', 'Set the years and units, then type the company’s actual income statement and balance sheet. Each year must balance before you forecast.'],
    assume: ['Step 2 of 5', 'Forecast assumptions', 'Tell the model how each line should develop: revenue growth, costs as a % of revenue, how long customers and suppliers take to pay, tax and dividends.'],
    segments: ['Step 3 of 5 · optional', 'Revenue by product', 'Build revenue as volume × price for each product or segment. Skip this step if you forecast total revenue directly.'],
    fixed: ['Step 4 of 5', 'Investment (capex)', 'Planned spending on land, buildings and machinery, and any assets you expect to sell. Depreciation follows automatically.'],
    debt: ['Step 5 of 5', 'Loans & financing', 'Existing loans, leases, a credit line and any new loans. The model shows whether the plan has a cash shortfall to finance.'],
    statements: ['Results', 'Financial statements', 'The full income statement, balance sheet and cash flow for every year. Nothing to type here.'],
    ratios: ['Results', 'KPIs', 'About 20 key figures: growth, margins, the working-capital cycle, liquidity, leverage and returns. Optional loan covenant tests.'],
    valuation: ['Results', 'Valuation', 'What the business is worth today, based on the cash it is forecast to generate (discounted cash flow).'],
    risks: ['Results', 'Risks', 'Risks found automatically from your numbers, your industry and your company size. For each one, type how you will avoid, transfer or hedge it.']
  };
  const TITLES = { dashboard: 'Overview', spread: 'Company & actuals', assume: 'Forecast assumptions', segments: 'Revenue by product', fixed: 'Capex', debt: 'Loans & financing', statements: 'Financial statements', ratios: 'KPIs', valuation: 'Valuation', risks: 'Risks' };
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
  const SECTIONS_PDF = [['summary', 'Summary & charts'], ['assumptions', 'Forecast assumptions'], ['is', 'Income statement'], ['bs', 'Balance sheet'], ['cf', 'Cash flow'], ['ratios', 'Key ratios & covenants'], ['valuation', 'Valuation (DCF)'], ['risks', 'Risk register'], ['glossary', 'Glossary & method notes']];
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
  const TABS = { dashboard: [tabDashboard, afterDashboard], spread: [tabSpread], assume: [tabAssume], segments: [tabSegments], fixed: [tabFixed], debt: [tabDebt], statements: [tabStatements], ratios: [tabRatios], valuation: [tabValuation], risks: [tabRisks] };
  function renderTab() {
    const a = document.activeElement;
    let keep = null;
    if (a && a.dataset && a.dataset.p && view.contains(a) && a.tagName === 'INPUT' && a.type !== 'checkbox') {
      keep = { p: a.dataset.p, i: a.dataset.i, v: a.value, s: a.selectionStart, e: a.selectionEnd };
    }
    const scrolls = Array.from(view.querySelectorAll('.table-wrap')).map(w => [w.scrollLeft, w.scrollTop]);
    const t = TABS[tab] || TABS.dashboard;
    view.innerHTML = pageHeader() + t[0]() + pageFooter();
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
    if (el.id === 'showHiddenRisks') { showHiddenRisks = el.checked; renderTab(); return; }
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
      state.segments.push({ id, name: L('Product ', 'منتج ') + (state.segments.length + 1), enabled: true, histVolume: [], histPrice: [], volume: { method: 'growth', values: blankArr() }, price: { method: 'growth', values: blankArr() }, cogsPct: blankArr() });
    } else if (list === 'debt.existing') {
      state.debt.existing.push({ id, name: L('Loan ', 'قرض ') + (state.debt.existing.length + 1), rate: 0, cp0: 0, lt0: 0, years: 5, cp: blankArr() });
    } else if (list === 'debt.leases') {
      state.debt.leases.push({ id, name: L('Lease ', 'عقد إيجار ') + (state.debt.leases.length + 1), pv0: 0, rate: 0, payment: blankArr(), exec: blankArr() });
    } else if (list === 'debt.newDebt') {
      state.debt.newDebt.push({ id, name: L('New loan ', 'قرض جديد ') + (state.debt.newDebt.length + 1), rate: 0, draw: blankArr(), cp: blankArr() });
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
    if (b.dataset.mode) { state.meta.mode = b.dataset.mode; showAllLines = false; changed(true); return; }
    if (b.dataset.amode) { assumeMode = b.dataset.amode; try { localStorage.setItem('sv:assumeMode', assumeMode); } catch (x) { /* ignore */ } renderTab(); return; }
    if (b.dataset.close) { closeDialog(); return; }
    if (b.dataset.stmt) { stmt = b.dataset.stmt; renderTab(); return; }
    if (b.dataset.addline) {
      const place = b.dataset.addline, id = SVStore.uid('L');
      (state.customLines = state.customLines || []).push({ id, name: L('New ' + SV.CUSTOM_PLACES[place].title.replace(/\s*\(.*\)$/, '').toLowerCase(), 'بند جديد'), place });
      if (tab !== 'spread') { tab = 'spread'; try { localStorage.setItem('sv:tab', tab); } catch (x) { /* ignore */ } }
      changed(true);
      const inp = view.querySelector('[data-p="customLines.#' + id + '.name"]');
      if (inp) { inp.scrollIntoView({ block: 'center' }); inp.focus(); inp.select(); }
      return;
    }
    if (b.dataset.rmline) {
      const key = b.dataset.rmline, l = by()[key];
      if (!l) return;
      const name = SVI18n.t(l.label);
      if ((hasHist(key) || hasAssume(key)) && !confirm(L('Remove “' + name + '”? Its numbers are taken out of the model, so the actual balance sheets may stop balancing until you move them to another line. “↺” under the table brings the item and its numbers back.',
        'حذف «' + name + '»؟ ستُستبعد أرقامه من النموذج، وقد تختل الميزانيات الفعلية حتى تنقلها إلى بند آخر. زر «↺» أسفل الجدول يعيد البند وأرقامه.'))) return;
      state.meta.removed = removedList().filter(k => k !== key).concat(key);
      // keep the numbers aside so "restore" brings them back
      const kept = state.meta.removedData || (state.meta.removedData = {});
      if (state.hist[key] || state.assume[key]) kept[key] = { hist: state.hist[key], assume: state.assume[key] };
      delete state.hist[key]; delete state.assume[key];
      changed(true); return;
    }
    if (b.dataset.restoreline) {
      const key = b.dataset.restoreline;
      const back = key === '*' ? removedList() : [key], kept = state.meta.removedData || {};
      back.forEach(k => {
        if (kept[k]) { if (kept[k].hist) state.hist[k] = kept[k].hist; if (kept[k].assume) state.assume[k] = kept[k].assume; delete kept[k]; }
      });
      state.meta.removed = removedList().filter(k => back.indexOf(k) < 0);
      changed(true); return;
    }
    if (b.dataset.delline) {
      const id = b.dataset.delline, line = (state.customLines || []).find(c => c.id === id);
      if (!line || !confirm(L('Remove the line “' + line.name + '” and its numbers?', 'حذف البند «' + line.name + '» وأرقامه؟'))) return;
      state.customLines = state.customLines.filter(c => c.id !== id);
      delete state.hist['c_' + id]; delete state.assume['c_' + id];
      changed(true); return;
    }
    if (b.dataset.add) { addItem(b.dataset.add); return; }
    if (b.dataset.riskadd) { (state.risks = state.risks || []).unshift({ id: SVStore.uid('k'), title: '', cat: 'operational', like: 3, impact: 3, avoid: '', transfer: '', hedge: '', owner: '' }); changed(true); const t0 = view.querySelector('.rk-ti'); if (t0) t0.focus(); return; }
    if (b.dataset.riskdel) { state.risks = (state.risks || []).filter(r => r.id !== b.dataset.riskdel); changed(true); return; }
    if (b.dataset.riskoff) { const rr = state.riskResp || (state.riskResp = {}), s = rr[b.dataset.riskoff] || (rr[b.dataset.riskoff] = {}); s.off = !s.off; changed(true); return; }
    if (b.dataset.riskfill) {
      const r = SVRisks.all(state, res).find(x => x.key === b.dataset.riskfill); if (!r) return;
      const rr = state.riskResp || (state.riskResp = {}), s = rr[r.key] || (rr[r.key] = {});
      ['avoid', 'transfer', 'hedge'].forEach(f => { if (!s[f]) s[f] = r.sug[f]; });
      changed(true); return;
    }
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
      const s0 = prompt(L('Starting value for ' + res.years[res.H] + ' (' + METHODS[m] + ')' + (unit ? ', in' + unit : ''), 'القيمة الابتدائية لسنة ' + res.years[res.H] + ' (' + t(METHODS[m]) + ')'), cur0);
      if (s0 === null) return;
      const st = prompt(L('Change per year (e.g. 0.5 adds 0.5' + unit + ' every year; use a negative number to step down)', 'التغير في كل سنة (مثلًا 0.5 يضيف 0.5 كل سنة؛ استخدم رقمًا سالبًا للتخفيض)'), '0');
      if (st === null) return;
      const start = parseNum(s0), step = parseNum(st);
      if (start === '' || step === '') { alert(L('Please enter numbers for both the starting value and the yearly change.', 'من فضلك أدخل أرقامًا للقيمة الابتدائية والتغير السنوي.')); return; }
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
    if (cmd === 'demo' && confirm(L('Replace the current model with the fictional demo company?', 'استبدال النموذج الحالي بالشركة التجريبية الوهمية؟'))) { state = SVStore.demo(); changed(true); }
    if (cmd === 'blank' && confirm(L('Start a new blank model? The current one is replaced (export it first to keep a copy).', 'بدء نموذج جديد فارغ؟ سيُستبدل النموذج الحالي (احفظه في ملف أولًا للاحتفاظ بنسخة).'))) { state = SVStore.blank(); tab = 'spread'; changed(true); }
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
      const mk = (name, cp, lt) => ({ id: SVStore.uid('d'), name, rate: 0, cp0: Math.round(cp), lt0: Math.round(lt), years: 5, cp: new Array(P()).fill(0).map((_, k) => (k < 5 ? Math.round(lt / 5) : 0)) });
      const add = [];
      if (V.debtCurrent[H] + V.debtNonCurrent[H] > 0) add.push(mk(L('Existing borrowings', 'القروض القائمة'), V.debtCurrent[H], V.debtNonCurrent[H]));
      if (!add.length) { alert(L('The last actual year has no borrowings to repay.', 'لا توجد قروض في آخر سنة فعلية.')); return; }
      const rateGuess = -V.interest[H] / Math.max(1, SV.fundedDebt(V, H));
      add.forEach(t => { t.rate = Math.round(rateGuess * 1000) / 10; });
      state.debt.existing = state.debt.existing.concat(add);
      changed(true);
    }
  });

  $('importFile').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try { state = SVStore.normalise(JSON.parse(rd.result)); changed(true); } catch (err) { alert(L('That file is not a valid model export: ', 'هذا الملف ليس نموذجًا محفوظًا صالحًا: ') + err.message); }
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
    block('BALANCE SHEET', lines().filter(l => ['ca', 'fa', 'nca', 'cl', 'ncl', 'eq'].indexOf(l.st) >= 0).map(l => [l.label, res.V[l.key]]));
    block('CASH FLOW', CF_ROWS.map(r => [r[1], res.cf[r[0]]]));
    block('KPIS', RATIO_GROUPS.reduce((acc, g) => acc.concat(g[1].map(r => [g[0] + ' - ' + r[1], res.ratios[r[0]]])), []));
    const d = res.dcf, pad = a => new Array(res.H).fill(NaN).concat(a);
    block('DCF (projected years)', [['EBIT', pad(d.rows.ebit)], ['Tax on EBIT', pad(d.rows.taxOnEbit)], ['D&A', pad(d.rows.da)], ['Capex (net)', pad(d.rows.capex)], ['Change in working capital', pad(d.rows.chgWC)], ['FCFF', pad(d.rows.fcff)], ['Discount factor', pad(d.rows.factor)], ['PV of FCFF', pad(d.rows.pv)]]);
    [['WACC', d.wacc], ['Terminal value', d.tv], ['PV of terminal value', d.pvTV], ['Enterprise value', d.ev], ['Equity value', d.bridge.equity], ['Value per share', d.perShare]].forEach(r => out.push(q(r[0]) + ',' + n(r[1])));
    SVStore.download(slug() + '-model.csv', out.join('\r\n'), 'text/csv');
  }

  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(renderTab, 150); });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderTab);
  // ------------------------------------------------------------ bridge for the Claude helper (js/assistant.js)
  // ------------------------------------------------------------ command bar: jump anywhere, run a command, or ask Claude
  const COMMANDS = [
    ['Overview', 'page', () => go('dashboard'), 'home dashboard summary river'],
    ['Company & actuals', 'page', () => go('spread'), 'history historical actual inputs settings years currency'],
    ['Forecast assumptions', 'page', () => go('assume'), 'drivers growth forecast assumptions'],
    ['Revenue by product', 'page', () => go('segments'), 'segments products volume price'],
    ['Capex', 'page', () => go('fixed'), 'fixed assets investment capex depreciation ppe'],
    ['Loans & financing', 'page', () => go('debt'), 'debt loans leases credit line revolver interest'],
    ['Income statement', 'statement', () => { stmt = 'is'; go('statements'); }, 'p&l profit loss income statement'],
    ['Balance sheet', 'statement', () => { stmt = 'bs'; go('statements'); }, 'balance sheet assets liabilities equity'],
    ['Cash flow statement', 'statement', () => { stmt = 'cf'; go('statements'); }, 'cash flow statement fcf free'],
    ['KPIs', 'page', () => go('ratios'), 'ratios kpi margins covenants liquidity leverage'],
    ['Valuation', 'page', () => go('valuation'), 'dcf wacc value per share valuation'],
    ['Simple mode (small companies)', 'command', () => { state.meta.mode = 'simple'; changed(true); }, 'simple small company sme easy basic mode مبسط'],
    ['Full mode (analysts)', 'command', () => { state.meta.mode = 'full'; changed(true); }, 'full analyst advanced detailed listed mode كامل'],
    ['Risks', 'page', () => go('risks'), 'risk risks register hedge transfer avoid insurance مخاطر تحوط تأمين'],
    ['Create PDF report', 'command', () => openReportDialog(), 'pdf report print'],
    ['Export data to Excel (CSV)', 'command', () => exportCsv(), 'excel csv export'],
    ['Save model to a file', 'command', () => SVStore.download(slug() + '.json', JSON.stringify(state, null, 2), 'application/json'), 'save json export file'],
    ['Open a model file', 'command', () => $('importFile').click(), 'open import load file'],
    ['Fill empty drivers from history', 'command', () => clickCmd('fillBlanks'), 'fill history averages drivers'],
    ['Load the demo company', 'command', () => clickCmd('demo'), 'demo sample example'],
    ['New blank model', 'command', () => clickCmd('blank'), 'new blank empty']
  ];
  function go(t) {
    tab = t; try { localStorage.setItem('sv:tab', tab); } catch (x) { /* ignore */ }
    view.classList.remove('enter'); renderTab(); void view.offsetWidth; view.classList.add('enter'); // fade the new page in
    window.scrollTo(0, 0);
  }
  function clickCmd(c) { const b = document.createElement('button'); b.dataset.cmd = c; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); }
  const cmdIn = $('cmdInput'), cmdList = $('cmdList');
  let cmdItems = [], cmdSel = 0;
  function cmdMatches(q) {
    q = q.trim().toLowerCase();
    const out = [];
    const yr = q.match(/^(19|20)\d\d$/);
    if (yr && res.years.indexOf(+q) >= 0) out.push([L('Show the year ', 'عرض سنة ') + q, 'year', () => setFocus(res.years.indexOf(+q))]);
    if (q) COMMANDS.forEach(c => { const hay = (c[0] + ' ' + c[3] + ' ' + t(c[0])).toLowerCase(); if (q.split(/\s+/).every(w => hay.indexOf(w) >= 0)) out.push(c); });
    else COMMANDS.slice(0, 6).forEach(c => out.push(c));
    const items = out.slice(0, 6);
    if (q) items.push([L('Ask Claude: “' + cmdIn.value.trim() + '”', 'اسأل Claude: «' + cmdIn.value.trim() + '»'), 'claude', () => window.SVAssistant && SVAssistant.ask(cmdIn.value.trim())]);
    return items;
  }
  function drawCmd() {
    cmdItems = cmdMatches(cmdIn.value);
    // a question reads better as a question to Claude than as a page jump
    const looksLikeQuestion = /[?؟]$|^(what|why|how|which|should|can|is|are|does|explain|compare|raise|lower|set|change|increase|reduce|add|make)\b|^(ما|ماذا|لماذا|كيف|هل|أي|اشرح|قارن|ارفع|اخفض|غيّر|غير|زد|قلل|أضف|اجعل)/i.test(cmdIn.value.trim());
    cmdSel = looksLikeQuestion ? cmdItems.length - 1 : 0;
    const TAG = { page: 'Page', statement: 'Statement', command: 'Action', year: 'Year', claude: '✦' };
    cmdList.innerHTML = cmdItems.map((c, k) => '<div role="option" class="cmd-o' + (k === cmdSel ? ' on' : '') + (c[1] === 'claude' ? ' ai' : '') + '" data-k="' + k + '" aria-selected="' + (k === cmdSel) + '"><span>' + esc(c[0]) + '</span><small>' + TAG[c[1]] + '</small></div>').join('');
    cmdList.hidden = !cmdItems.length; cmdIn.setAttribute('aria-expanded', String(!cmdList.hidden));
  }
  function runCmdItem(k) {
    const c = cmdItems[k]; if (!c) return;
    closeCmd(); c[2]();
  }
  function closeCmd() { cmdList.hidden = true; cmdIn.setAttribute('aria-expanded', 'false'); cmdIn.value = ''; cmdIn.blur(); }
  cmdIn.addEventListener('focus', drawCmd);
  cmdIn.addEventListener('input', drawCmd);
  cmdIn.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); cmdSel = (cmdSel + (e.key === 'ArrowDown' ? 1 : -1) + cmdItems.length) % cmdItems.length;
      cmdList.querySelectorAll('.cmd-o').forEach((o, k) => { o.classList.toggle('on', k === cmdSel); o.setAttribute('aria-selected', String(k === cmdSel)); });
    }
    if (e.key === 'Enter') { e.preventDefault(); runCmdItem(cmdSel); }
    if (e.key === 'Escape') { e.stopPropagation(); closeCmd(); }
  });
  cmdList.addEventListener('pointerdown', e => { const o = e.target.closest('.cmd-o'); if (o) { e.preventDefault(); runCmdItem(+o.dataset.k); } });
  cmdIn.addEventListener('blur', () => setTimeout(() => { cmdList.hidden = true; }, 120));
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); cmdIn.focus(); cmdIn.select(); } });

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
