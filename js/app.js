/* Spreads & Valuation — UI. Every input writes into `state`, the engine re-runs, and the active tab re-renders
   (focus, caret and scroll are restored so typing is uninterrupted). */
(() => {
  'use strict';
  const { SECTIONS, METHODS, PCT_METHODS, CF_ROWS, KPI_GROUPS, RATIO_INDEX } = SV;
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
  const parseNum = s => SVChecks.parse(s).value;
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
  // The app is for micro and small companies. Lines that mainly matter to larger or listed companies are never offered; one still
  // shows when an opened model holds a number in it, so a total never includes a hidden amount.
  const LARGE_ONLY = new Set(['rnd', 'otherAmort', 'intIncome', 'gainSale', 'otherAdj', 'stockPrice', 'shares', 'mktSec', 'investments',
    'otherIntang', 'accumAmort', 'netIntang', 'cip', 'otherNCL', 'apic', 'otherReserves']);
  // small-company lines that many businesses do not need: offered under "Show all lines"
  const OPTIONAL = new Set(['advPay', 'taxPayable', 'downPay']);
  const hasHist = key => histIdx().some(i => Math.abs(num(res.V[key] ? res.V[key][i] : 0)) > 0.5);
  const hasAssume = key => ((state.assume[key] || {}).values || []).some(v => v !== '' && v != null && +v !== 0);
  const hiddenLine = key => LARGE_ONLY.has(key) && !(res.V[key] || []).some(v => Math.abs(v) > 0.5);
  const quietLine = key => hiddenLine(key) || (OPTIONAL.has(key) && !hasHist(key) && !hasAssume(key));
  // Items the user removed because they do not apply to this company (state.meta.removed). A removed item stays out of sight
  // on every page unless it still holds a number (e.g. from a schedule), so a total never includes a hidden amount.
  const NO_REMOVE = new Set(['sales', 'cogs', 'cash', 'reOpening']);
  const removedList = () => state.meta.removed || [];
  const isRemoved = key => removedList().indexOf(key) >= 0 && !(res.V[key] || []).some(v => Math.abs(v) > 0.5);
  const canRemove = l => !l.custom && l.kind !== 'calc' && !l.check && !NO_REMOVE.has(l.key);
  // ------------------------------------------------------------ summary bar, sidebar status
  function renderKPIs() {
    renderYears();
    $('kpis').innerHTML = topTiles().map(t => '<div class="kpi"><div class="k">' + esc(t.k) + '</div><div class="v ' + (t.cls || '') + '">' + t.v + '</div><div class="s">' + esc(t.s) + '</div></div>').join('');
    $('unitsLabel').textContent = unitsTxt() ? 'Amounts in ' + unitsTxt() : '';
    // sidebar status markers
    const V = res.V, H = res.H, N = res.N;
    const histBad = histIdx().some(i => Math.abs(V.check[i]) > 0.5);
    const gap = projIdx().some(i => V.fundingGap[i] > 0.5);

    const assumeEmpty = !Object.keys(state.assume || {}).length;
    const openRisks = SVRisks.all(state, res).filter(r => !r.off && (r.level.k === 'crit' || r.level.k === 'high') && !r.handled).length;
    const pg = p => issues.filter(x => x.page === p), mark = (p, other) => { const l = pg(p); return l.length ? [l.some(x => x.sev === 'bad') ? 'bad' : 'warn', String(l.length)] : other; };
    const pr = SVPlan.progress(state);
    const st = { risks: openRisks ? ['warn', String(openRisks)] : ['', ''], spread: histBad ? ['bad', '!'] : ['ok', '✓'], assume: assumeEmpty ? ['warn', '•'] : ['ok', '✓'], debt: gap ? ['warn', '!'] : ['ok', '✓'], plan: pr.done ? [pr.done === pr.of ? 'ok' : '', pr.done === pr.of ? '✓' : pr.done + '/' + pr.of] : ['', ''] };
    const mc = V.sales.some(v => v > 0) ? SVMonths.build(state, res, 0) : null;
    st.months = mc && mc.short ? ['warn', '!'] : ['', ''];
    ['spread', 'assume', 'segments', 'fixed', 'debt', 'valuation'].forEach(p => { st[p] = mark(p, st[p] || ['', '']); });
    if (!V.sales.some(v => v > 0)) { ['spread', 'assume', 'debt', 'risks'].forEach(k => { st[k] = ['', '']; }); } // nothing typed yet
    document.querySelectorAll('[data-status]').forEach(el => {
      const s = st[el.dataset.status] || ['', ''];
      el.className = 'st ' + s[0]; el.textContent = s[1];
      const n = pg(el.dataset.status).length;
      el.title = n ? L(n + (n === 1 ? ' number to check' : ' numbers to check'), 'أرقام تحتاج مراجعة: ' + n) : { spread: histBad ? 'An actual-year balance sheet does not balance' : 'Actual years balance', assume: assumeEmpty ? 'No drivers yet' : 'Drivers set', months: mc && mc.short ? L('Cash runs out during ' + mc.year, 'ينفد النقد خلال ' + mc.year) : '', debt: gap ? 'The plan has a cash shortfall to finance' : 'No cash shortfall', risks: openRisks ? L(openRisks + ' high or critical risks without a plan', 'مخاطر مرتفعة أو حرجة بلا خطة: ' + openRisks) : '' }[el.dataset.status] || '';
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
    if (tab === 'dashboard') renderTab();
  }
  function renderYears() {
    const f = focusIdx();
    const yrs = $('years');
    yrs.innerHTML = res.years.map((y, i) => '<button type="button" tabindex="-1" data-fy="' + i + '" class="yr' + (i < res.H ? ' a' : '') + (i === f ? ' on' : '') + '">' +
      String(y).slice(-2) + (i < res.H ? 'A' : 'E') + '</button>').join('') + (res.N > 10 ? '' : '<span class="yr-h">Drag to move through the years</span>');
    yrs.setAttribute('aria-valuemin', res.years[0]); yrs.setAttribute('aria-valuemax', res.years[res.N - 1]);
    yrs.setAttribute('aria-valuenow', res.years[f]); yrs.setAttribute('aria-valuetext', yl(f));
    const on = yrs.querySelector('.yr.on');
    if (on && yrs.scrollWidth > yrs.clientWidth && (on.offsetLeft < yrs.scrollLeft || on.offsetLeft + on.offsetWidth > yrs.scrollLeft + yrs.clientWidth)) yrs.scrollLeft = on.offsetLeft - (yrs.clientWidth - on.offsetWidth) / 2;
  }
  const amt = v => (isFinite(v) ? (v < 0 ? '−' : '') + cur() + ' ' + bigAmt(Math.abs(v) * SVRisks.unitScale(state.meta.units)) : 'n/a');
  const cashAt = i => res.V.cash[i] + res.V.mktSec[i] + res.V.excessSec[i];
  /** Shown above the input steps, so the owner sees at once what each change does. */
  function topTiles() {
    const V = res.V, i = focusIdx(), g = res.ratios.salesGrowth[i], gap = V.fundingGap[i], y = res.years[i];
    return [
      { k: L('Sales in ' + y, 'المبيعات في ' + y), v: amt(V.sales[i]), s: isFinite(g) ? L((g >= 0 ? '+' : '') + pct1(g) + ' on the year before', (g >= 0 ? '+' : '') + pct1(g) + ' عن السنة السابقة') : L('first year', 'السنة الأولى') },
      { k: L('Profit in ' + y, 'الربح في ' + y), v: amt(V.npaui[i]), cls: V.npaui[i] < 0 ? 'bad' : '', s: L('after all costs and tax', 'بعد كل التكاليف والضريبة') },
      gap > 0.5 ? { k: L('Cash missing in ' + y, 'النقد الناقص في ' + y), v: amt(gap), cls: 'bad', s: L('needs a loan or lower spending', 'يحتاج قرضًا أو خفض الإنفاق') }
        : { k: L('Cash at end of ' + y, 'النقد في نهاية ' + y), v: amt(cashAt(i)), s: L('in hand and in the bank', 'بالصندوق والبنك') },
      { k: L('Business value today', 'قيمة الشركة اليوم'), v: amt(res.dcf.bridge.equity), s: L('after repaying loans', 'بعد سداد القروض') }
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

  // ------------------------------------------------------------ DASHBOARD
  // Tabs along the top; the overview compares one year with another: two trend cards, two breakdown rings, then small figures with bars.
  let dashTab = 'overview', dashVs = 'prev';
  try { dashTab = localStorage.getItem('sv:dashTab') || 'overview'; dashVs = localStorage.getItem('sv:dashVs') || 'prev'; } catch (e) { /* ignore */ }
  const DASH_TABS = [['overview', L('Overview', 'نظرة عامة')], ['trends', L('Trends', 'الاتجاهات')], ['is', L('Profit & loss', 'الأرباح والخسائر')], ['bs', L('Balance sheet', 'الميزانية')], ['cf', L('Cash flow', 'التدفق النقدي')]];
  const callout = (kind, icon, html) => '<div class="callout ' + kind + '"><b class="i">' + icon + '</b><div>' + html + '</div></div>';
  const cmpIdx = i => { const k = dashVs === 'last' ? res.H - 1 : i - 1; return k >= 0 && k !== i ? k : -1; };
  /** Every income and cost line of one year. Income less costs is always the net profit. */
  function moneyParts(i) {
    const skip = { commonDiv: 1, otherAdj: 1 }, inn = [], out = [], sg = res.schedules.sg, k = i - res.H;
    lines().forEach(l => {
      if (l.st !== 'is' || l.kind === 'calc' || skip[l.key]) return;
      const v = res.V[l.key][i];
      if (Math.abs(v) < 0.5) return;
      if (l.key === 'sales' && k >= 0 && sg.any && sg.sales[k] > 0) {
        sg.list.forEach(s => { if (s.sales[k] > 0.5) inn.push({ name: s.name || L('Product', 'منتج'), value: s.sales[k] }); });
        const rest = v - inn.reduce((a, x) => a + x.value, 0);
        if (Math.abs(rest) > 0.5) { inn.length = 0; inn.push({ name: t(l.label), value: v }); } // never show parts that do not add up
        return;
      }
      (v > 0 ? inn : out).push({ name: t(l.label), value: Math.abs(v) });
    });
    const by = (a, b) => b.value - a.value;
    return { inn: inn.sort(by), out: out.sort(by) };
  }
  const costsAt = i => moneyParts(i).out.reduce((a, x) => a + x.value, 0);
  /** Change against the comparison year. good: which direction is good news (1 up, -1 down). Margins change in points. */
  function delta(now, was, good, pts) {
    if (!isFinite(now) || !isFinite(was) || (!pts && was <= 0)) return '';
    const d = pts ? (now - was) * 100 : (now / was - 1) * 100;
    if (Math.abs(d) < 0.05) return '<span class="dl-c">' + L('no change', 'بدون تغير') + '</span>';
    const kind = d * good > 0 ? 'good' : good < 0 ? '' : 'bad', n = Math.abs(d) >= 10 ? Math.abs(d).toFixed(0) : Math.abs(d).toFixed(1);
    return '<span class="dl-c ' + kind + '"><span aria-hidden="true">' + (d > 0 ? '↑' : '↓') + '</span><span class="sr">' + (d > 0 ? L('up', 'زيادة') : L('down', 'انخفاض')) + ' </span>' + n + (pts ? L(' points', ' نقطة') : '%') + '</span>';
  }
  function dashHeader() {
    return '<div class="dash-h"><h1>' + TITLES.dashboard + '</h1><div class="dash-bar"><div class="dash-tabs" role="tablist">' +
      DASH_TABS.map(x => '<button role="tab" data-dtab="' + x[0] + '" aria-selected="' + (dashTab === x[0]) + '">' + x[1] + '</button>').join('') + '</div><div class="dash-act">' +
      '<button class="small" data-tab="spread">' + L('Update past results', 'تحديث النتائج السابقة') + '</button><button class="small" data-cmd="pdf">' + L('Download & print', 'تنزيل وطباعة') + '</button></div></div></div>';
  }
  function dashPick() {
    const f = focusIdx(), opt = (v, txt, on) => '<option value="' + v + '"' + (on ? ' selected' : '') + '>' + txt + '</option>';
    return '<div class="dash-pick"><select data-dash="year" aria-label="' + L('Year to show', 'السنة المعروضة') + '">' +
      res.years.map((y, i) => opt(i, y + (i < res.H ? L(' · past', ' · سابقة') : L(' · forecast', ' · متوقعة')), i === f)).join('') + '</select><span>' + L('compared with', 'مقارنة بـ') + '</span><select data-dash="vs" aria-label="' + L('Compare with', 'المقارنة مع') + '">' +
      opt('prev', L('the year before', 'السنة السابقة لها'), dashVs !== 'last') + opt('last', L('last past year (' + res.years[res.H - 1] + ')', 'آخر سنة فعلية (' + res.years[res.H - 1] + ')'), dashVs === 'last') + '</select></div>';
  }
  function tabDashboard() {
    const V = res.V;
    if (!V.sales.some(v => v > 0)) {
      const st = (n, page, title, text) => '<button class="start-s" data-tab="' + page + '"><b>' + n + '</b><span><strong>' + title + '</strong><small>' + text + '</small></span></button>';
      return card(L('Start here', 'ابدأ من هنا'), '<div class="start">' +
        st('✦', 'idea', L('Starting something new?', 'تبدأ مشروعًا جديدًا؟'), L('Answer a few questions and get a forecast.', 'أجب عن أسئلة قليلة واحصل على توقعات.')) +
        st(1, 'spread', L('Type your past results', 'أدخل نتائجك السابقة'), L('Sales, costs, cash and loans for the last 1 to 3 years.', 'المبيعات والتكاليف والنقد والقروض لآخر سنة إلى ثلاث سنوات.')) +
        st(2, 'assume', L('Say what you expect', 'حدد توقعاتك'), L('How fast sales grow and what things cost.', 'سرعة نمو المبيعات وحجم التكاليف.')) +
        st(3, 'grow', L('See how to grow', 'اعرف كيف تنمو'), L('Ideas tested on your own numbers.', 'أفكار مجرّبة على أرقامك.')) + '</div>',
        '<button class="small" data-cmd="demo">' + L('Look at an example first', 'شاهد مثالًا أولًا') + '</button>');
    }
    if (dashTab === 'trends') return dashTrends();
    if (dashTab === 'is' || dashTab === 'bs') { stmt = dashTab; return tabStatements(true); }
    if (dashTab === 'cf') { stmt = 'cf'; return dashPick() + dashRiver() + tabStatements(true); }
    return dashOverview();
  }
  function dashRiver() {
    const y = res.years[focusIdx()];
    return card(L('Where the money goes · ' + y, 'أين تذهب الأموال · ' + y), '<div class="chart river-wrap" id="chRiver"></div>', '', L('Follow the year’s sales through the costs to the cash that is left.', 'تتبع مبيعات السنة عبر التكاليف حتى النقد المتبقي.'));
  }
  function dashTrends() {
    return '<div class="grid-2">' +
      card(L('Sales and profit', 'المبيعات والربح'), '<div class="chart" id="chRev"></div>', '<div class="legend" id="lgRev"></div>', L('Lighter bars are past years, the rest are your forecast.', 'الأعمدة الفاتحة سنوات سابقة والباقي توقعاتك.')) +
      card(L('Cash at the end of each year', 'النقد في نهاية كل سنة'), '<div class="chart" id="chCash"></div>', '', L('Below the line means the plan is short of cash that year.', 'أسفل الخط يعني أن الخطة تعاني عجزًا نقديًا في تلك السنة.')) +
      card(L('What is left from every 100 of sales', 'المتبقي من كل 100 مبيعات'), '<div class="chart" id="chMar"></div>', '<div class="legend" id="lgMar"></div>', L('After the direct cost of what you sell, and after every cost and tax.', 'بعد التكلفة المباشرة لما تبيعه، وبعد كل التكاليف والضريبة.')) +
      card(L('Loans still owed', 'القروض المتبقية'), '<div class="chart" id="chDebt"></div>', '', L('What the business owes to banks and other lenders at the end of each year.', 'ما على الشركة للبنوك والمقرضين في نهاية كل سنة.')) + '</div>';
  }
  function dashOverview() {
    const V = res.V, d = res.dcf, i = focusIdx(), y = res.years[i], c = cmpIdx(i), R = res.ratios, at = a => (c < 0 ? NaN : a[c]);
    const big = (title, value, dl, id) => '<section class="card dc"><h2>' + title + '</h2><div class="dc-v"><b' + (value < 0 ? ' class="bad"' : '') + '>' + amt(value) + '</b>' + dl + '</div><div class="chart" id="' + id + '"></div></section>';
    const small = (title, value, dl, id, bad) => '<section class="card dc"><h2>' + title + '</h2><div class="dc-v"><b' + (bad ? ' class="bad"' : '') + '>' + value + '</b>' + dl + '</div><div class="chart" id="' + id + '"></div></section>';
    const ring = (title, id, foot) => '<section class="card dc"><h2>' + title + '</h2><div class="ring" id="' + id + '"></div>' + (foot || '') + '</section>';
    const eq = d.bridge.equity, opm = V.ebit.map((v, k) => v / V.sales[k]);
    const gaps = projIdx().filter(k => V.fundingGap[k] > 0.5), worst = gaps.length ? gaps.reduce((a, k) => (V.fundingGap[k] > V.fundingGap[a] ? k : a)) : -1;
    const risks = SVRisks.all(state, res).filter(r => !r.off && (r.level.k === 'crit' || r.level.k === 'high'));
    const costs = costsAt(i), net = cashAt(i) - V.fundingGap[i];

    // only what needs attention
    const checks = [];
    const badBS = allIdx().filter(k => Math.abs(V.check[k]) > 0.5).map(k => res.years[k]);
    if (badBS.length) checks.push(callout('bad', '✕', L('The balance sheet does not balance in ' + badBS.join(', ') + '. Go to <button class="link" data-tab="spread">Past results</button> and check the entries.', 'الميزانية غير متوازنة في ' + badBS.join('، ') + '. انتقل إلى <button class="link" data-tab="spread">النتائج السابقة</button> وراجع المدخلات.')));
    const badCF = projIdx().filter(k => Math.abs(res.cf.reconcile[k]) > 0.5).map(k => res.years[k]);
    if (badCF.length) checks.push(callout('bad', '✕', L('Cash flow does not reconcile in ' + badCF.join(', ') + '.', 'التدفق النقدي غير مطابق في ' + badCF.join('، ') + '.')));
    if (gaps.length) checks.push(callout('bad', '!', L('The plan runs short of cash. The largest shortfall is ' + amt(V.fundingGap[worst]) + ' in ' + res.years[worst] + '. <button class="link" data-tab="debt">See loans and cash</button>', 'الخطة تعاني نقصًا في النقد. أكبر عجز هو ' + amt(V.fundingGap[worst]) + ' في ' + res.years[worst] + '. <button class="link" data-tab="debt">عرض القروض والنقد</button>')));
    const sz = SVRisks.sizeOf(state, res);
    if (sz.tooBig) checks.push(callout('info', 'i', L('Sales are above ' + cur() + ' ' + bigAmt(sz.limit) + ' a year. This app is made for micro and small companies, so it leaves out items that only larger companies use.', 'المبيعات أعلى من ' + cur() + ' ' + bigAmt(sz.limit) + ' سنويًا. هذا التطبيق مخصص للشركات متناهية الصغر والصغيرة، لذلك لا يعرض البنود التي تستخدمها الشركات الأكبر فقط.') +
      ' <button class="link" data-cmd="demo">' + L('Open the small-company example', 'فتح مثال الشركة الصغيرة') + '</button>'));

    const gr = SVGrow.ladder(state, res), nx = gr.steps[gr.next == null ? 4 : gr.next];
    const next = '<div class="next-step"><div><small>' + L('Growth step ' + (gr.next == null ? 5 : gr.next + 1) + ' of 5', 'خطوة النمو ' + (gr.next == null ? 5 : gr.next + 1) + ' من 5') + '</small><b>' + esc(nx.title) + '</b><p>' + esc(nx.todo) + '</p></div><button class="primary" data-tab="grow">' + L('Open the growth plan', 'فتح خطة النمو') + '</button></div>';
    const go2 = (page, label) => '<button class="link" data-tab="' + page + '">' + label + ' <span class="arr" aria-hidden="true">→</span></button>';
    const fact = (title, value, text, page, label) => '<section class="card dc"><h2>' + title + '</h2><div class="dc-v"><b>' + value + '</b></div><p>' + text + '</p>' + go2(page, label) + '</section>';
    const story = SVReport.story(state, res).map(p => '<p class="story">' + p + '</p>').join('');
    return dashPick() + (checks.length ? '<div class="stack">' + checks.join('') + '</div>' : '') +
      '<div class="dash-2">' + big(L('Revenue', 'الإيرادات'), V.sales[i], delta(V.sales[i], at(V.sales), 1), 'dRev') + big(L('Expenses & costs', 'المصروفات والتكاليف'), costs, c < 0 ? '' : delta(costs, costsAt(c), -1), 'dCost') +
      ring(L('Revenue breakdown', 'تفاصيل الإيرادات'), 'dRingIn', !state.useSegments ? '<p class="ring-f">' + go2('segments', L('Split sales by product', 'قسّم المبيعات حسب المنتج')) + '</p>' : '') + ring(L('Expenses & costs breakdown', 'تفاصيل المصروفات والتكاليف'), 'dRingOut') + '</div>' +
      '<div class="dash-4">' + small(L('Operating profit', 'الربح التشغيلي'), amt(V.ebit[i]), delta(V.ebit[i], at(V.ebit), 1), 'dOp', V.ebit[i] < 0) + small(L('Operating margin', 'هامش الربح التشغيلي'), pct1(opm[i]), delta(opm[i], at(opm), 1, 1), 'dOpm', opm[i] < 0) +
      small(L('Net profit', 'صافي الربح'), amt(V.npaui[i]), delta(V.npaui[i], at(V.npaui), 1), 'dNet', V.npaui[i] < 0) + small(L('Net profit margin', 'هامش صافي الربح'), pct1(R.npatPct[i]), delta(R.npatPct[i], at(R.npatPct), 1, 1), 'dNetm', R.npatPct[i] < 0) + '</div>' +
      '<div class="dash-3">' + small(net < 0 ? L('Cash missing at the end of ' + y, 'النقد الناقص في نهاية ' + y) : L('Cash at the end of ' + y, 'النقد في نهاية ' + y), amt(Math.abs(net)), net < 0 || c < 0 ? '' : delta(net, cashAt(c) - V.fundingGap[c], 1), 'dCash', net < 0) +
      fact(L('Business value today', 'قيمة الشركة اليوم'), isFinite(eq) ? amt(eq) : L('Not clear yet', 'غير محددة بعد'), isFinite(eq) ? L('After repaying loans, for someone who wants ' + pct1(d.wacc) + ' a year on their money.', 'بعد سداد القروض، لمن يريد عائد ' + pct1(d.wacc) + ' سنويًا على أمواله.') : L('The required return must be higher than the long-term growth rate.', 'يجب أن يكون العائد المطلوب أعلى من معدل النمو طويل الأجل.'), 'valuation', L('See how it is worked out', 'عرض طريقة الحساب')) +
      fact(L('Serious risks', 'المخاطر الكبيرة'), String(risks.length), risks.length ? L('The first one: ', 'أولها: ') + esc(risks[0].title) + '.' : L('None found. Keep checking as your numbers change.', 'لا توجد. تابع المراجعة كلما تغيرت أرقامك.'), 'risks', L('See how to avoid them', 'عرض كيفية تجنبها')) + '</div>' +
      next + card(L('In short', 'باختصار'), '<div class="stack">' + story + '</div>');
  }
  function riverData(i) {
    const V = res.V, cf = res.cf;
    const rev = Math.max(0, V.sales[i]), cogs = Math.max(0, -V.cogs[i]);
    const ebitda = V.ebit[i] - V.depOpex[i] - V.otherAmort[i];
    const opex = Math.max(0, rev - cogs - Math.max(0, ebitda));
    const flows1 = [{ name: 'Cost of sales', value: cogs, kind: 'cost' }, { name: 'Operating costs', value: opex, kind: 'cost' }];
    const d = { revenue: rev, flows1, uses: [] };
    if (ebitda <= 0.5) { d.note = t('Operating loss: costs exceed revenue before depreciation'); return d; }
    flows1.push({ name: 'Operating cash profit', value: ebitda, kind: 'cash' });
    if (i === 0) { d.note = t('Cash uses start from the second year'); return d; }
    const tax = Math.max(0, -V.currentTax[i]);
    const fin = Math.max(0, -(V.npbt[i] - V.ebit[i]));
    const inv = Math.max(0, -(cf.capex[i] + cf.chgIntang[i]));
    const wc = Math.max(0, -cf.chgWC[i]);
    const fcf = cf.fcf[i];
    const uses = [{ name: 'Tax', value: tax, kind: 'use' }, { name: 'Interest & other', value: fin, kind: 'use' }, { name: 'Equipment', value: inv, kind: 'use' }, { name: 'Stock & unpaid invoices', value: wc, kind: 'use' }];
    if (fcf > 0.5) uses.push({ name: 'Cash left', value: fcf, kind: 'cash' });
    else d.note = L('More cash went out than came in: ' + fmtN(fcf), 'خرج نقد أكثر مما دخل: ' + fmtN(fcf));
    d.uses = uses.filter(u => u.value > 0.5);
    return d;
  }
  function afterDashboard() {
    const V = res.V, idx = allIdx(), lab = idx.map(i => String(res.years[i])), f = focusIdx();
    const c1 = cssVar('--series-1'), c2 = cssVar('--series-2'), c3 = cssVar('--series-3'), neg = cssVar('--neg');
    const pctF = v => (isFinite(v) ? (v * 100).toFixed(1) + '%' : 'n/a'), legend = (id, xs) => { $(id).innerHTML = xs.map(x => '<span><i style="background:' + x[1] + '"></i>' + x[0] + '</span>').join(''); };
    if ($('chRiver')) C.cashRiver($('chRiver'), riverData(f), x => (Math.abs(x) >= 1e6 ? (x / 1e6).toFixed(1) + 'm' : Math.abs(x) >= 1e3 ? Math.round(x / 1e3) + 'k' : String(Math.round(x))));
    if ($('chRev')) {
      const names = [L('Sales', 'المبيعات'), L('Profit after tax', 'الربح بعد الضريبة')], mar = [L('After direct costs', 'بعد التكلفة المباشرة'), L('After all costs and tax', 'بعد كل التكاليف والضريبة')];
      legend('lgRev', [[names[0], c1], [names[1], c2]]); legend('lgMar', [[mar[0], c1], [mar[1], c2]]);
      C.groupedBars($('chRev'), lab, [{ name: names[0], values: idx.map(i => V.sales[i]), color: c1 }, { name: names[1], values: idx.map(i => V.npaui[i]), color: c2 }], fmtN, res.H);
      C.divergingBars($('chCash'), lab, idx.map(i => cashAt(i) - V.fundingGap[i]), fmtN, { pos: c1, neg });
      const per = a => idx.map(i => (V.sales[i] > 0 ? a[i] / V.sales[i] * 100 : 0)), one = v => (+v).toFixed(1);
      C.groupedBars($('chMar'), lab, [{ name: mar[0], values: per(V.grossProfit), color: c1 }, { name: mar[1], values: per(V.npaui), color: c2 }], one, res.H);
      C.divergingBars($('chDebt'), lab, idx.map(i => V.debtCurrent[i] + V.debtNonCurrent[i]), fmtN, { pos: c3, neg });
    }
    if ($('dRev')) {
      const parts = moneyParts(f), costs = idx.map(costsAt), pick = i => setFocus(i), hist = L('Past results', 'نتائج سابقة'), fc = L('Forecast', 'توقعات');
      const tot = xs => xs.reduce((a, x) => a + x.value, 0), pal = [c1, c2, c3, '#a5dcc6', '#f7bdb8', '#cfd6d7'], words = { total: L('TOTAL', 'الإجمالي'), others: n => L(n + ' others', n + ' أخرى') };
      C.trendArea($('dRev'), lab, idx.map(i => V.sales[i]), { split: res.H, focus: f, color: c1, past: c3, fmt: fmtN, names: [hist, fc], pick });
      C.trendArea($('dCost'), lab, costs, { split: res.H, focus: f, color: c2, past: c3, fmt: fmtN, names: [hist, fc], pick });
      C.ring($('dRingIn'), parts.inn, { colors: pal, total: amt(tot(parts.inn)), words, fmt: fmtN });
      C.ring($('dRingOut'), parts.out, { colors: pal, total: amt(tot(parts.out)), words, fmt: fmtN });
      const bars = (id, vals, fmt) => C.miniBars($(id), lab, vals, { focus: f, color: c1, neg, fmt, pick });
      bars('dOp', idx.map(i => V.ebit[i]), fmtN); bars('dOpm', idx.map(i => V.ebit[i] / V.sales[i]), pctF); bars('dNet', idx.map(i => V.npaui[i]), fmtN); bars('dNetm', idx.map(i => res.ratios.npatPct[i]), pctF);
      bars('dCash', idx.map(i => cashAt(i) - V.fundingGap[i]), fmtN);
    }
  }

  // ------------------------------------------------------------ HISTORICAL SPREAD
  function tabSpread() {
    const m = state.meta;
    const settings = '<div class="fields">' +
      field('First actual year', 'meta.firstYear', m.firstYear, { plain: 1 }) + field('Actual years (1–10)', 'meta.histYears', m.histYears) + field('Forecast years (1–15)', 'meta.projYears', m.projYears) +
      field('Currency', 'meta.currency', m.currency, { text: 1 }) + field('Units', 'meta.units', m.units, { text: 1 }) +
      field(L('Industry', 'النشاط'), 'meta.industry', m.industry || '', { options: SVRisks.INDUSTRIES() }) + field(L('Company size', 'حجم الشركة'), 'meta.size', m.size || 'auto', { options: SVRisks.SIZES() }) + '</div>';
    const hi = histIdx();
    const used = l => quietLine(l.key) || isRemoved(l.key) ? false : l.kind === 'calc' || l.custom || KEY_HIST.has(l.key) || (l.key === 'reOpening') || hi.some(i => Math.abs(num(getP('hist.' + l.key, i))) > 0);
    let rows = '', hidden = 0;
    Object.keys(SECTIONS).forEach(sec => {
      const secL = lines().filter(l => l.st === sec && l.key !== 'excessSec' && l.key !== 'fundingGap' && !isRemoved(l.key) && !hiddenLine(l.key));
      if (!secL.length) return;
      if (!showAllLines && !secL.some(used)) { hidden += secL.length; return; }
      rows += '<tr class="section"><td colspan="' + (hi.length + 1) + '"><span class="sec-t">' + SECTIONS[sec] + '</span>' + addLineButtons(sec) + '</td></tr>';
      secL.forEach(l => {
        if (!showAllLines && !used(l)) { hidden++; return; }
        const cls = l.check ? 'check' : l.grand ? 'grand' : l.total ? 'total' : l.sub ? 'sub' : l.kind === 'calc' ? 'calc' : '';
        const label = l.custom
          ? '<span class="custom-line own">' + cell('customLines.#' + l.id + '.name', null, l.label, { text: 1, label: 'Line name' }) + '<button class="icon" data-delline="' + l.id + '" title="Remove this line" aria-label="' + esc(L('Remove', 'حذف') + ' ' + l.label) + '">✕</button></span><small class="added">' + esc(SV.CUSTOM_PLACES[l.custom].title) + (l.signed ? ' · enter with its sign' : '') + '</small>'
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
    const toggle = '<label class="field check" style="padding:0"><input type="checkbox" id="showAllLines"' + (showAllLines ? ' checked' : '') + '>Show all ' + lines().filter(l => !hiddenLine(l.key)).length + ' lines' + (!showAllLines && hidden ? ' <small>(' + hidden + ' unused hidden)</small>' : '') + '</label>';
    const bad = hi.filter(i => Math.abs(res.V.check[i]) > 0.5);
    const status = bad.length ? '' // the list of numbers to check at the top of the page explains each difference
      : '<div class="callout ok"><b class="i">✓</b><div>All actual-year balance sheets balance.</div></div>';
    return card(L('About the company', 'عن الشركة'), settings, '', L('How many past and forecast years to show, and the currency and units you type amounts in.', 'عدد السنوات السابقة والمتوقعة، والعملة والوحدات التي تكتب بها المبالغ.')) +
      card(L('Your past results', 'نتائجك السابقة'), status + '<div style="height:10px"></div><div class="table-wrap tall"><table class="fin" id="spreadTable">' + yearHead('Line item (' + unitsTxt() + ')', hi) + '<tbody>' + rows + '</tbody></table></div>' + removedBar(), toggle,
        L('Copy the figures from your accounts or your notebook, all as positive numbers; costs are subtracted for you. Press Enter to move down. Grey rows are worked out for you. ✕ removes an item your company does not have.',
          'انقل الأرقام من حساباتك أو دفترك، وكلها موجبة؛ تُطرح التكاليف تلقائيًا. اضغط Enter للانتقال لأسفل. الصفوف الرمادية تُحسب تلقائيًا. زر ✕ يحذف بندًا لا يوجد لدى شركتك.'));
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
  const KEY_HIST = new Set(['sales', 'cogs', 'sga', 'depOpex', 'interest', 'currentTax', 'commonDiv', 'cash', 'ar', 'inventory',
    'land', 'building', 'machinery', 'accumDep', 'debtCurrent', 'ap', 'accruedExp', 'debtNonCurrent', 'common']);

  // ------------------------------------------------------------ ASSUMPTIONS
  function fmtAvg(m, v) {
    if (!isFinite(v)) return '–';
    if (PCT_METHODS[m]) return v.toFixed(1) + '%';
    if (m.indexOf('days') === 0) return Math.round(v) + 'd';
    return fmtN(v);
  }
  const KEY_DRIVERS = [
    ['sales', 'Revenue growth', 'How much revenue grows each year'], ['cogs', 'Cost of sales', 'Direct cost of what you sell'],
    ['sga', L('Running costs', 'المصروفات التشغيلية'), L('Salaries, rent, marketing, office', 'رواتب وإيجار وتسويق ومكتب')], ['depOpex', 'Depreciation', L('Wear of equipment and buildings', 'استهلاك المعدات والمباني')],
    ['intIncome', 'Interest earned on investments', 'Return on surplus cash'],
    ['currentTax', 'Income tax rate', 'Tax on profit before tax'], ['commonDiv', L('Owner withdrawals', 'مسحوبات المالك'), L('Share of profit the owner takes out', 'نسبة الربح التي يسحبها المالك')],
    ['cash', 'Operating cash balance', 'Cash kept in the business'], ['ar', L('Customers pay in', 'يدفع العملاء خلال'), 'How long customers take to pay'],
    ['inventory', L('Stock', 'المخزون'), 'How long stock is held before it is sold'], ['ap', L('You pay suppliers in', 'تدفع للموردين خلال'), 'How long you take to pay suppliers'],
    ['accruedExp', L('Unpaid bills', 'فواتير غير مسددة'), 'Costs incurred, not yet paid'], ['advPay', 'Advance payments to suppliers', ''], ['otherCA', 'Other current assets', '']
  ];
  function unitOf(m) { return PCT_METHODS[m] ? '%' : m.indexOf('days') === 0 ? 'days' : unitsTxt(); }
  function tabAssumeSimple() {
    const H = res.H, first = res.H;
    const cards = KEY_DRIVERS.filter(x => !quietLine(x[0]) && !isRemoved(x[0])).map(([key, title, help]) => {
      const l = by()[key], a = state.assume[key] || {}, m = a.method || l.def;
      const hasHist = histIdx().some(i => Math.abs(res.V[key][i]) > 0.5);
      const vals = (a.values || []).slice(0, res.P);
      if (!hasHist && !vals.some(v => v !== '' && v != null && +v !== 0)) return '';
      const same = vals.length && vals.every(v => String(v) === String(vals[0]));
      const avg = SV.histAverage(res, key, m);
      const segs = state.useSegments && (key === 'sales' || key === 'cogs') && res.schedules.sg.any;
      const input = m === 'flat' ? '<span class="dm">Held at last actual value</span>'
        : '<input data-p="assume.' + key + '.values" data-all="1" data-t="n" inputmode="decimal" value="' + esc(same ? disp(vals[0]) : '') + '" placeholder="' + (vals.length ? 'varies' : '—') + '" aria-label="' + esc(title) + '"' + (segs ? ' disabled' : '') + '><span class="u">' + esc(unitOf(m)) + '</span>';
      return '<div class="driver"><div class="dl">' + esc(title) + '</div><div class="dm">' + esc(t(METHODS[m])) + (help ? ' · ' + esc(t(help)) : '') + (segs ? ' · <b>' + L('set on the Products page', 'يُحدد في صفحة المنتجات') + '</b>' : '') + '</div>' +
        '<div class="di">' + input + '</div>' +
        '<div class="dh"><span>History: ' + fmtAvg(m, avg) + (isFinite(avg) && m !== 'flat' ? ' <button class="link" data-fill="' + key + '">use</button>' : '') + '</span><span title="First forecast year and its growth vs the last actual year">' + res.years[first] + 'E: ' + fmtN(Math.abs(res.V[key][first])) + ' <b>(' + growthTxt(res.V[key][first], res.V[key][first - 1]) + ')</b></span></div></div>';
    }).join('');
    void H;
    return card(L('What do you expect?', 'ماذا تتوقع؟'), '<div class="drivers">' + cards + '</div>', '<button class="small" data-cmd="fillBlanks">Fill empty drivers from history</button>',
      L('One number applies to every forecast year. “History” is the average of your past years; “use” copies it in.', 'رقم واحد يُطبق على كل السنوات المتوقعة. «التاريخي» هو متوسط سنواتك السابقة؛ و«استخدام» ينسخه.'));
  }
  function tabAssume() {
    const modeBtn = (k, t) => '<button data-amode="' + k + '" aria-pressed="' + (assumeMode === k) + '">' + t + '</button>';
    const switcher = '<div class="row"><div class="seg">' + modeBtn('simple', L('Same every year', 'نفس القيمة كل سنة')) + modeBtn('detailed', L('Different each year', 'قيمة مختلفة كل سنة')) + '</div></div>';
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
      const secLines = lines().filter(l => l.st === sec && l.kind === 'in' && l.methods && !quietLine(l.key) && !isRemoved(l.key));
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
    const lite = !anySold; // purchases only; asset sales show when an opened model has them
    const body = sec(L('What you plan to buy', 'ما تخطط لشرائه')) + inRow(L('Equipment, vehicles &amp; furniture', 'المعدات والسيارات والأثاث'), 'fixedAssets.additions.machinery') + inRow(L('Buildings &amp; shop fit-out', 'المباني وتجهيز المحل'), 'fixedAssets.additions.building') +
      inRow('Land', 'fixedAssets.additions.land') + (lite && !fa.addCip.some(x => x) ? '' : inRow('Other / CIP', 'fixedAssets.additions.cip')) + outRow(L('Total to buy', 'إجمالي المشتريات'), fa.grossAdditions, 'total') +
      (lite ? '' : sec('Disposals (assets sold)') + disp3('Land', 'land') + disp3('Building', 'building') + disp3('Machinery', 'machinery') + disp3('Other', 'other') +
      sec('PP&amp;E summary') + outRow('Book value of disposals', fa.bvDisposed) + outRow('Net book additions', fa.netBookAdditions) + outRow('Disposal proceeds', fa.proceeds) +
      outRow('Acc. depreciation of disposals', fa.accDepDisposed) + outRow('Gain / (loss) on disposals', fa.gain, 'total') + outRow('Net capex (additions − proceeds)', fa.netPlantExp, 'total')) +
      sec(L('What the business will own', 'ما ستملكه الشركة')) + ['land', 'building', 'machinery', 'cip', 'grossPlant', 'accumDep', 'netPPE'].filter(k => !hiddenLine(k)).map(k => outRow(by()[k].label, pi.map(i => V[k][i]), by()[k].total || by()[k].sub ? 'total' : 'calc')).join('') +
      outRow('Depreciation charge', pi.map(i => -V.depOpex[i]));
    return card(L('Equipment and other big purchases', 'المعدات والمشتريات الكبيرة'), '<div class="table-wrap tall"><table class="fin">' + yearHead('(' + unitsTxt() + ')', pi) + '<tbody>' + body + '</tbody></table></div>', '',
      L('Things that last several years go here, not in running costs; their cost is spread over the years as depreciation.', 'ما يدوم عدة سنوات يُسجَّل هنا لا ضمن المصروفات، وتُوزَّع تكلفته على السنوات كإهلاك.'));
  }

  // ------------------------------------------------------------ DEBT
  function tabDebt() {
    const pi = projIdx(), V = res.V, sch = res.schedules;
    const head = yearHead('', pi);
    const inRow = (lbl, path) => '<tr><td>' + lbl + '</td>' + pi.map((i, k) => '<td>' + cell(path, k, getP(path, k), { label: lbl + ' ' + res.years[i] }) + '</td>').join('') + '</tr>';
    const outRow = (lbl, arr, cls) => '<tr class="' + (cls || 'calc') + '"><td>' + lbl + '</td>' + pi.map((i, k) => '<td' + numCls(arr[k]) + '>' + fmtN(arr[k]) + '</td>').join('') + '</tr>';
    const need = '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + outRow(L('Cash missing', 'النقد الناقص'), pi.map(i => V.fundingGap[i]), 'total') +
      outRow(L('Extra cash built up', 'فائض نقدي متراكم'), pi.map(i => V.excessSec[i])) + outRow('Total borrowings', pi.map(i => SV.fundedDebt(V, i) - V.fundingGap[i])) +
      outRow(L('Interest on the missing cash', 'فائدة النقد الناقص'), sch.gap.interest) + outRow('Interest earned on surplus cash', sch.gap.income) +
      outRow('Finance costs (interest)', pi.map(i => -V.interest[i])) + '</tbody></table></div>';
    const dv = state.debt, rateIn = (path, val, ph, lbl) => '<label class="field">' + lbl + '<input data-p="' + path + '" data-t="n" inputmode="decimal" value="' + esc(disp(val)) + '" placeholder="' + esc(ph) + '"></label>';
    const gapRates = '<div class="tranche-h">' +
      rateIn('debt.gapRate', dv.gapRate, pct1(sch.gap.gapRate[0]), L('Interest rate on missing cash %', 'سعر الفائدة على التمويل المطلوب %')) +
      rateIn('debt.surplusRate', dv.surplusRate, pct1(sch.gap.surplusRate[0]), L('Interest earned on extra cash %', 'الفائدة المكتسبة على فائض النقد %')) + '</div>';

    const rateRow = arr => '<tr class="rate-row"><td>Interest rate this year</td>' + pi.map((i, k) => '<td>' + pct1(arr[k]) + '</td>').join('') + '</tr>';
    const rateFields = (p, t) => field('Rate %', p + '.rate', t.rate) + (!num(t.rateStep) && !t.pik ? '' : field('Rate change per year (pp)', p + '.rateStep', t.rateStep) +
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
    const revolver = '<div class="tranche"><div class="tranche-h">' + field(L('Overdraft interest rate %', 'سعر فائدة السحب على المكشوف %'), 'debt.revolver.rate', rv.rate) + (num(rv.rateStep) ? field('Rate change per year (pp)', 'debt.revolver.rateStep', rv.rateStep) : '') +
      '<button class="small" data-cmd="revolverToGap" title="' + L('Set the overdraft to cover each year’s cash shortfall', 'ضبط السحب على المكشوف لتغطية العجز النقدي في كل سنة') + '">' + L('Cover the cash shortfall', 'تغطية العجز النقدي') + '</button></div>' +
      '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow(L('Amount drawn at year end', 'المبلغ المسحوب في نهاية السنة'), 'debt.revolver.balance') + rateRow(sch.nf.revolverRate) +
      outRow('Interest', sch.nf.revolver.map((b, k) => b * sch.nf.revolverRate[k]), 'total') + '</tbody></table></div></div>';

    const nd = (state.debt.newDebt || []).map((t, n) => {
      const r = sch.nf.tranches[n], p = 'debt.newDebt.#' + t.id;
      return '<div class="tranche"><div class="tranche-h">' + field('Name', p + '.name', t.name, { text: 1 }) + rateFields(p, t) +
        '<button class="small" data-del="debt.newDebt" data-id="' + t.id + '">Remove</button></div>' +
        '<div class="table-wrap"><table class="fin">' + head + '<tbody>' + inRow(L('Loan received', 'القرض المستلم'), p + '.draw') + inRow('Current portion (due within a year)', p + '.cp') +
        outRow('Long-term balance', r.lt) + rateRow(r.rate) + outRow('Interest', r.interest, 'total') + pikRow(r) + '</tbody></table></div></div>';
    }).join('');

    const histDebt = V.debtCurrent[res.H - 1] + V.debtNonCurrent[res.H - 1];
    // borrowings on the last balance sheet = existing loans + lease liabilities
    const tranTotal = (state.debt.existing || []).reduce((s, t) => s + num(t.cp0) + num(t.lt0), 0) + (state.debt.leases || []).reduce((s, t) => s + num(t.pv0), 0);
    const recon = Math.abs(histDebt - tranTotal) > 0.5 ? '<p class="hint" style="color:var(--bad)">' + L('The ' + res.years[res.H - 1] + ' balance sheet shows ' + fmtN(histDebt) + ' of borrowings; the loans and leases on this page total ' + fmtN(tranTotal) + '.',
      'تُظهر ميزانية ' + res.years[res.H - 1] + ' قروضًا بقيمة ' + fmtN(histDebt) + '؛ بينما يبلغ إجمالي القروض والإيجارات في هذه الصفحة ' + fmtN(tranTotal) + '.') + '</p>' : '';
    return card(L('Is there enough cash?', 'هل يكفي النقد؟'), need + '<div style="height:12px"></div>' + gapRates, '', L('When the plan runs short, the missing cash shows here; add a loan or an overdraft to cover it. Interest is counted on the balance at the start of each year. Leave a rate empty to use the suggested one.',
      'عندما تنقص الأموال في الخطة يظهر العجز هنا؛ أضف قرضًا أو سحبًا على المكشوف لتغطيته. تُحسب الفائدة على الرصيد في بداية كل سنة. اترك السعر فارغًا لاستخدام السعر المقترح.')) +
      card('Existing loans', recon + (ex || '<p class="empty">No existing loans. Forecast borrowings are zero until you add one.</p>'),
        '<button class="small" data-cmd="tranchesFromSpread">Create from last year’s balances</button><button class="small" data-add="debt.existing">+ Add loan</button>',
        L('Loans you already have. “Due within a year” is the part you repay the following year.', 'القروض الحالية. «المستحق خلال سنة» هو الجزء الذي تسدده في السنة التالية.')) +
      (lsB ? card(L('Leases', 'عقود الإيجار'), lsB) : '') +
      card(L('Bank overdraft', 'السحب على المكشوف'), revolver, '', L('Money you can draw from the bank when cash is short.', 'أموال يمكنك سحبها من البنك عند نقص النقد.')) +
      card('New loans', nd || '<p class="empty">No new loans.</p>', '<button class="small" data-add="debt.newDebt">+ Add loan</button>', L('Loans you plan to take. Type the amount in the year you receive it, then what falls due within a year.', 'القروض التي تخطط لها. اكتب المبلغ في سنة استلامه، ثم الجزء المستحق خلال سنة.'));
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
      const secL = lines().filter(l => l.st === sec && !isRemoved(l.key) && !hiddenLine(l.key));
      if (!secL.length) return;
      out.push({ section: SECTIONS[sec], sec });
      secL.forEach(l => out.push({ key: l.key, label: l.label, vals: res.V[l.key], cls: l.check ? 'check' : l.grand ? 'grand' : l.total ? 'total' : l.sub ? 'sub' : '', check: !!l.check, raw: l.raw, important: l.total || l.grand || l.sub || l.check || !!l.custom }));
    });
    return out;
  }
  function tabStatements(inDash) {
    const idx = allIdx();
    const rows = stmtRows().filter(r => r.section || !hideEmpty || r.important || r.vals.some(v => isFinite(v) && Math.abs(v) > 0.5)).map(r => {
      if (r.section) return '<tr class="section"><td colspan="' + (idx.length + 1) + '"><span class="sec-t">' + r.section + '</span>' + (r.sec ? addLineButtons(r.sec) : '') + '</td></tr>';
      return '<tr class="' + r.cls + '"><td>' + esc(r.label) + '</td>' + idx.map(i => {
        const v = r.vals[i];
        if (r.check) return '<td' + (i < res.H ? ' class="h' : ' class="') + (isFinite(v) && Math.abs(v) > 0.5 ? ' bad' : '') + '">' + (!isFinite(v) ? '' : Math.abs(v) > 0.5 ? fmtN(v) : '✓') + '</td>';
        const how = r.key ? SVChecks.editable(state, res, r.key, i) : null, c0 = (i < res.H ? 'h' : '') + (isFinite(v) && Math.round(v) < 0 ? ' neg' : '');
        if (how === 'edit') return '<td class="' + c0 + '"><input class="cell st-in" data-ed="' + r.key + '" data-i="' + i + '" inputmode="decimal" value="' + (Math.round(v) ? fmtN(v) : '') + '" placeholder="–" aria-label="' + esc(t(r.label) + ' ' + res.years[i]) + '"></td>';
        if (how) return '<td class="' + c0 + '"><button class="st-go" data-tab="' + how + '" title="' + esc(L('Worked out on the page: ' + TITLES[how], 'يُحسب في صفحة: ' + TITLES[how])) + '">' + fmtN(v) + '</button></td>';
        return '<td class="' + c0 + '">' + (r.raw ? (isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '') : fmtN(v)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    const segBtn = (k, t) => '<button data-stmt="' + k + '" aria-pressed="' + (stmt === k) + '">' + t + '</button>';
    return card(inDash ? DASH_TABS.find(x => x[0] === stmt)[1] : 'Financial statements', '<div class="table-wrap tall"><table class="fin">' + yearHead('(' + unitsTxt() + ')', idx) + '<tbody>' + rows + '</tbody></table></div>',
      (inDash ? '' : '<div class="seg">' + segBtn('is', 'Income statement') + segBtn('bs', 'Balance sheet') + segBtn('cf', 'Cash flow') + '</div>') +
      '<label class="field check" style="padding:0"><input type="checkbox" id="hideEmpty"' + (hideEmpty ? ' checked' : '') + '>Hide empty rows</label>',
      (stmt === 'cf' ? '' : L('Click any figure in green to change it; the totals follow. For a forecast year the app adjusts the driver behind it, such as growth or % of revenue. Underlined figures open the page they come from. ', 'انقر أي رقم أخضر لتغييره وستتحدث الإجماليات. وفي سنوات التوقع يعدّل التطبيق المحرك الذي ينتجه مثل النمو أو النسبة من الإيرادات. الأرقام المسطرة تفتح الصفحة التي تأتي منها. ')) +
      L('Shaded columns are past years (A), the rest are forecast (E).', 'الأعمدة المظللة سنوات سابقة (A) والباقي توقعات (E).'));
  }

  // ------------------------------------------------------------ RATIOS
  function tabRatios() {
    const idx = allIdx();
    const why = {}; SVReport.KEY_RATIOS.forEach(r => { why[r[0]] = r[2]; });
    const groups = KPI_GROUPS.map(g => '<tr class="section"><td colspan="' + (idx.length + 1) + '">' + g[0] + '</td></tr>' + g[1].map(r =>
      '<tr class="kpi-row"><td>' + esc(r[1]) + (why[r[0]] ? '<small>' + esc(why[r[0]]) + '</small>' : '') + '</td>' + idx.map(i => '<td' + hcls(i) + '>' + fmtR(res.ratios[r[0]][i], r[2]) + '</td>').join('') + '</tr>').join('')).join('');
    return card(L('Key ratios', 'المؤشرات المالية'), '<div class="table-wrap tall"><table class="fin">' + yearHead('KPI', idx) + '<tbody>' + groups + '</tbody></table></div>');
  }

  // ------------------------------------------------------------ VALUATION
  /** One required return, and the value of the whole business. */
  function tabValuation() {
    const v = state.valuation, d = res.dcf, b = d.bridge, r = d.rows, ks = r.year.map((_, k) => k), exit = d.terminal === 'exit';
    const inputs = '<div class="fields">' +
      '<label class="field">' + L('Required return % a year', 'العائد المطلوب % سنويًا') + '<input data-p="valuation.simpleRate" data-t="n" inputmode="decimal" value="' + esc(disp(v.simpleRate)) + '" placeholder="' + (SV.wacc(v).wacc * 100).toFixed(1) + '"></label>' +
      field(L('After the last forecast year', 'بعد آخر سنة متوقعة'), 'valuation.terminal', v.terminal, { options: [['gordon', L('The business keeps growing slowly', 'تستمر الشركة في النمو ببطء')], ['exit', L('The business is sold', 'تُباع الشركة')]] }) +
      (exit ? field(L('Sold for how many years of cash profit', 'البيع مقابل كم سنة من الربح النقدي'), 'valuation.exitMultiple', v.exitMultiple) : field(L('Long-term growth %', 'النمو طويل الأجل %'), 'valuation.growth', v.growth)) +
      field(L('Tax rate %', 'نسبة الضريبة %'), 'valuation.taxRate', v.taxRate) + '</div>';
    const row = (lbl, arr, cls) => '<tr class="' + (cls || '') + '"><td>' + lbl + '</td>' + ks.map(k => '<td' + numCls(arr[k]) + '>' + fmtN(arr[k]) + '</td>').join('') + '</tr>';
    const flows = '<div class="table-wrap"><table class="fin"><thead><tr><th>(' + esc(unitsTxt()) + ')</th>' + r.year.map(y => '<th>' + y + 'E</th>').join('') + '</tr></thead><tbody>' +
      row(L('Operating profit', 'الربح التشغيلي'), r.ebit) + row(L('− Tax on it', '− الضريبة عليه'), r.taxOnEbit) + row(L('+ Depreciation (not paid in cash)', '+ الإهلاك (لا يُدفع نقدًا)'), r.da) + row(L('− Equipment bought', '− شراء المعدات'), r.capex) +
      row(L('± Cash tied up in stock and unpaid invoices', '± نقد محجوز في المخزون والفواتير غير المحصلة'), r.chgWC) + row(L('Cash the business earns', 'النقد الذي تكسبه الشركة'), r.fcff, 'total') + row(L('What it is worth today', 'قيمته اليوم'), r.pv, 'total') + '</tbody></table></div>';
    const kv = rows => '<div class="kv">' + rows.map(x => '<span' + (x[2] ? ' class="t"' : '') + '>' + x[0] + '</span><span' + (x[2] ? ' class="t"' : '') + '>' + x[1] + '</span>').join('') + '</div>';
    const bridge = kv([[L('Cash earned in the ' + res.P + ' forecast years', 'النقد المكتسب في سنوات التوقع (' + res.P + ')'), fmtN(d.sumPV)], [L('Cash earned after that', 'النقد المكتسب بعد ذلك'), fmtN(d.pvTV)], [L('The whole business', 'الشركة كاملة'), fmtN(d.ev), 1], [L('− Loans still owed', '− القروض المتبقية'), fmtN(-b.debt)],
      [L('+ Cash in hand', '+ النقد المتاح'), fmtN(b.cash)]].concat(Math.abs(b.invest) > 0.5 ? [['+ Long-term investments', fmtN(b.invest)]] : [], [[L('What the owner’s business is worth', 'قيمة الشركة للمالك'), fmtN(b.equity), 1]]));
    const sens = SV.dcfSensitivity(state, res, [-2, -1, 0, 1, 2], exit ? [-2, -1, 0, 1, 2] : [-1, -0.5, 0, 0.5, 1]);
    const sensT = '<div class="table-wrap"><table class="fin sens"><thead><tr><th>' + L('Return ↓ / ', 'العائد ↓ / ') + (exit ? L('years of profit', 'سنوات الربح') : L('growth', 'النمو')) + ' →</th>' +
      sens.term.map(x => '<th>' + (exit ? x.toFixed(1) + 'x' : pct1(x)) + '</th>').join('') + '</tr></thead><tbody>' +
      sens.grid.map((rw, a) => '<tr><th>' + pct1(sens.wacc[a]) + '</th>' + rw.map((x, c) => '<td' + (a === 2 && c === 2 ? ' class="center"' : '') + '>' + fmtN(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    return '<div class="grid-2">' + card(L('What the business is worth', 'كم تساوي الشركة'), bridge, '', L('At the end of ' + d.valuationYear + ', in ' + unitsTxt() + '.', 'في نهاية ' + d.valuationYear + '، بوحدة ' + unitsTxt() + '.')) +
      card(L('What the value depends on', 'ما تعتمد عليه القيمة'), inputs, '', L('Required return: the yearly return an owner or buyer wants for the risk of this business. It is usually well above the bank deposit rate.', 'العائد المطلوب: العائد السنوي الذي يطلبه المالك أو المشتري مقابل مخاطر الشركة، وعادةً ما يكون أعلى بكثير من سعر فائدة الودائع.')) + '</div>' +
      card(L('Where the value comes from', 'مصدر القيمة'), flows, '', L('Cash earned each year before loans. Money received later is worth less today, so each year is reduced by the required return.', 'النقد المكتسب كل سنة قبل القروض. المال الذي يأتي لاحقًا أقل قيمة اليوم، لذلك تُخفَّض كل سنة بالعائد المطلوب.')) +
      card(L('If things turn out differently', 'إذا تغيرت الظروف'), sensT, '', L('The value for other returns and growth rates. The marked cell is your current choice.', 'القيمة عند معدلات عائد ونمو أخرى. الخلية المحددة هي اختيارك الحالي.'));
  }

  // ------------------------------------------------------------ GROWTH PLAN (js/grow.js works out the steps and tests the ideas)
  let growUndo = null;
  function tabGrow() {
    const G = SVGrow, lad = G.ladder(state, res), bi = res.V.sales[res.H - 1] > 0 ? res.H - 1 : res.H, be = G.breakEven(res, bi), list = G.ideas(state, res), all = G.combined(state, res), y1 = res.years[res.H];
    const plus = v => (!isFinite(v) || Math.abs(v) < 0.5 ? '–' : (v > 0 ? '+' : '') + amt(v)), cls = v => (v > 0.5 ? 'good' : v < -0.5 ? 'bad' : '');
    const steps = '<ol class="ladder">' + lad.steps.map((s, k) => {
      const now = k === (lad.next == null ? 4 : lad.next);
      return '<li class="' + (s.ok ? 'ok' : now ? 'next' : '') + '"><span class="ld-n">' + (s.ok ? '✓' : k + 1) + '</span><div><b>' + esc(s.title) + '</b><p>' + esc(s.now) + '</p>' +
        (now ? '<p class="ld-do"><strong>' + L('Do this next: ', 'افعل هذا الآن: ') + '</strong>' + esc(s.todo) + '</p>' : '') + '</div></li>';
    }).join('') + '</ol>';
    const top = Math.max(be.sales, be.need);
    const beBody = isFinite(be.need) && be.sales > 0
      ? '<p class="big-fig">' + amt(be.month) + ' <small>' + L('of sales a month covers all your costs', 'مبيعات شهريًا تغطي كل تكاليفك') + '</small></p>' +
        '<div class="be-bar" role="img" aria-label="' + esc(L('Sales compared with the sales needed to cover costs', 'المبيعات مقارنة بالمبيعات اللازمة لتغطية التكاليف')) + '"><i style="width:' + (be.sales / top * 100).toFixed(1) + '%"></i><b style="inset-inline-start:' + (be.need / top * 100).toFixed(1) + '%"></b></div>' +
        '<p class="story">' + (be.safety >= 0 ? L('You sell about ' + amt(be.salesMonth) + ' a month. Sales could fall ' + pct1(be.safety) + ' before you make a loss.', 'تبيع نحو ' + amt(be.salesMonth) + ' شهريًا. يمكن أن تنخفض المبيعات ' + pct1(be.safety) + ' قبل أن تخسر.')
          : L('You sell about ' + amt(be.salesMonth) + ' a month. You need ' + amt(be.month - be.salesMonth) + ' more a month to stop the loss.', 'تبيع نحو ' + amt(be.salesMonth) + ' شهريًا. تحتاج ' + amt(be.month - be.salesMonth) + ' إضافية شهريًا لوقف الخسارة.')) + '</p>'
      : '<p class="empty">' + L('Type last year’s sales and costs first.', 'أدخل مبيعات وتكاليف السنة الماضية أولًا.') + '</p>';
    const ideaCard = x => '<article class="idea' + (x.on ? ' on' : '') + '"><label class="idea-t"><input type="checkbox" data-p="grow.' + x.key + '.on" data-t="b"' + (x.on ? ' checked' : '') + '><b>' + esc(x.title) + '</b></label>' +
      '<label class="idea-s"><span>' + esc(x.ask) + '</span><input data-p="grow.' + x.key + '.size" data-t="n" inputmode="decimal" value="' + esc(disp(x.size)) + '"><span class="u">' + (x.unit === '%' ? '%' : L('days', 'يوم')) + '</span></label>' +
      '<dl><div><dt>' + L('Profit a year', 'الربح السنوي') + '</dt><dd class="' + cls(x.effect.profit) + '">' + plus(x.effect.profit) + '</dd></div><div><dt>' + L('Cash after a year', 'النقد بعد سنة') + '</dt><dd class="' + cls(x.effect.cash) + '">' + plus(x.effect.cash) + '</dd></div><div><dt>' + L('Business value', 'قيمة الشركة') + '</dt><dd class="' + cls(x.effect.value) + '">' + plus(x.effect.value) + '</dd></div></dl>' +
      (x.note ? '<p class="hint">' + esc(x.note) + '</p>' : '') +
      '<details' + (x.on ? ' open' : '') + '><summary>' + L('How to do it', 'كيف تنفذها') + '</summary><ul>' + x.how.map(h => '<li>' + esc(h) + '</li>').join('') + '</ul></details></article>';
    const cmp = all ? '<div class="table-wrap"><table class="fin grow-t"><thead><tr><th></th><th>' + L('Now', 'الآن') + '</th><th>' + L('With your ideas', 'مع أفكارك') + '</th><th>' + L('Change', 'التغير') + '</th></tr></thead><tbody>' +
      [[L('Profit in ' + y1, 'الربح في ' + y1), all.profitNow, all.profitNew], [L('Cash at end of ' + y1, 'النقد في نهاية ' + y1), all.cashNow, all.cashNew], [L('Business value', 'قيمة الشركة'), all.valueNow, all.valueNew]].map(x =>
        '<tr><td>' + x[0] + '</td><td>' + amt(x[1]) + '</td><td><b>' + amt(x[2]) + '</b></td><td class="' + cls(x[2] - x[1]) + '">' + plus(x[2] - x[1]) + '</td></tr>').join('') + '</tbody></table></div>' +
      (state.useSegments ? '<p class="hint">' + L('This replaces the forecast by product with one sales forecast.', 'سيحل توقع واحد للمبيعات محل التوقع حسب المنتج.') + '</p>' : '') +
      '<div class="rk-a"><button class="primary" data-growapply="1">' + L('Put these in my forecast', 'أضفها إلى توقعاتي') + '</button></div>'
      : '<p class="empty">' + L('Tick one or more ideas above to see their effect together.', 'اختر فكرة أو أكثر بالأعلى لترى أثرها معًا.') + '</p>';
    return (growUndo ? '<div class="callout ok"><b class="i">✓</b><div>' + L('The ideas are now in your forecast.', 'أصبحت الأفكار ضمن توقعاتك.') + ' <button class="link" data-growundo="1">' + L('Undo', 'تراجع') + '</button></div></div>' : '') +
      '<div class="grid-2">' + card(L('Your growth steps', 'خطوات نموك'), steps, '', L('Take them in order: each step makes the next one safer.', 'نفذها بالترتيب: كل خطوة تجعل التالية أكثر أمانًا.')) +
      card(L('Sales you need to cover your costs', 'المبيعات اللازمة لتغطية تكاليفك'), beBody, '', L('From ' + res.years[bi] + (bi < res.H ? ' results' : ' forecast') + ', treating running costs and interest as fixed.', (bi < res.H ? 'من نتائج ' : 'من توقعات ') + res.years[bi] + '، مع اعتبار المصروفات التشغيلية والفوائد ثابتة.')) + '</div>' +
      card(L('Ideas tested on your numbers', 'أفكار مجرّبة على أرقامك'), list.length ? '<div class="ideas">' + list.map(ideaCard).join('') + '</div>' : '<p class="empty">' + L('Type your past results and forecast first.', 'أدخل نتائجك السابقة وتوقعاتك أولًا.') + '</p>', '',
        L('The idea that brings in the most cash comes first. Change the size and tick what you can really do. Running costs are assumed to stay the same when sales rise.', 'الفكرة التي تجلب أكبر نقد تظهر أولًا. غيّر الحجم واختر ما يمكنك تنفيذه فعلًا. يُفترض ثبات المصروفات التشغيلية عند زيادة المبيعات.')) +
      (list.length ? card(L('Your ideas together', 'أفكارك معًا'), cmp) : '');
  }

  // ------------------------------------------------------------ RISKS (js/risks.js finds them; the user plans the response)
  let showHiddenRisks = false;
  const bigAmt = x => (x >= 1e9 ? (x / 1e9).toFixed(2) + L(' bn', ' مليار') : x >= 1e6 ? (x / 1e6).toFixed(1) + L(' m', ' مليون') : x >= 1e3 ? (x / 1e3).toFixed(1) + L(' k', ' ألف') : String(Math.round(x)));
  function riskPath(r, f) { return r.auto ? 'riskResp.' + r.key + '.' + f : 'risks.#' + r.id + '.' + f; }
  function riskBlock(r) {
    const CATS = SVRisks.CATS();
    const title = r.auto ? '<b class="rk-t">' + esc(r.title) + '</b>'
      : '<input class="rk-ti" dir="auto" data-p="' + riskPath(r, 'title') + '" data-t="s" value="' + esc(r.title) + '" placeholder="' + esc(L('Describe the risk', 'صف الخطر')) + '" aria-label="' + esc(L('Risk', 'الخطر')) + '">' +
        '<select data-p="' + riskPath(r, 'cat') + '" data-t="s" aria-label="' + esc(L('Type of risk', 'نوع الخطر')) + '">' + Object.keys(CATS).map(k => '<option value="' + k + '"' + (r.cat === k ? ' selected' : '') + '>' + esc(CATS[k]) + '</option>').join('') + '</select>';
    return '<div class="risk lv-' + r.level.k + (r.off ? ' off' : '') + '">' +
      '<div class="rk-h">' + (r.auto ? '<span class="rk-lv">' + esc(r.level.t) + '</span>' : '') + title + '<span class="rk-src">' + esc(r.sourceText) + '</span></div>' +
      (r.why ? '<p class="rk-why">' + esc(r.why) + '</p>' : '') +
      (r.off ? '' : '<label class="rk-box"><span class="rk-bt">' + L('How to avoid it', 'كيف تتجنبه') + '</span>' +
        '<textarea dir="auto" rows="2" data-p="' + riskPath(r, 'avoid') + '" data-t="s" placeholder="' + esc(r.sug ? L('Suggestion: ', 'مقترح: ') + r.sug : L('Type how you will avoid it…', 'اكتب كيف ستتجنبه…')) + '" aria-label="' + esc(L('How to avoid it', 'كيف تتجنبه') + ' — ' + r.title) + '">' + esc(r.avoid) + '</textarea></label>') +
      '<div class="rk-a">' + (r.auto && !r.off && r.sug && !r.avoid ? '<button class="small" data-riskfill="' + esc(r.key) + '">' + L('Use the suggestion', 'استخدام المقترح') + '</button>' : '') +
      (r.auto ? '<button class="small" data-riskoff="' + esc(r.key) + '">' + (r.off ? L('Show again', 'إظهار مجددًا') : L('Not relevant — hide', 'غير مهم — إخفاء')) + '</button>'
        : '<button class="small" data-riskdel="' + esc(r.id) + '">' + L('Remove', 'حذف') + '</button>') + '</div></div>';
  }
  function tabRisks() {
    const R = SVRisks, all = R.all(state, res), sz = R.sizeOf(state, res), ind = state.meta.industry || '';
    const shown = all.filter(r => !r.off), hidden = all.filter(r => r.off);
    const planned = shown.filter(r => r.handled).length, groups = R.byType(shown);
    const profile = '<div class="fields">' + field(L('Industry', 'النشاط'), 'meta.industry', ind, { options: R.INDUSTRIES() }) +
      field(L('Company size', 'حجم الشركة'), 'meta.size', state.meta.size || 'auto', { options: R.SIZES() }) + '</div>' +
      '<p class="hint" style="margin-top:8px">' + L('Size used: ', 'الحجم المستخدم: ') + '<b>' + esc(R.SIZE_NAME(sz.key)) + '</b>' +
      (sz.isAuto ? L(' — from last actual revenue of ', ' — من آخر إيرادات فعلية بقيمة ') + esc(cur()) + ' ' + bigAmt(sz.revenue) : '') + '.</p>' +
      (ind ? '' : '<div class="callout warn"><b class="i">!</b><div>' + L('Choose the industry to add the risks typical for your kind of business.', 'اختر النشاط لإضافة المخاطر الشائعة في نوع عملك.') + '</div></div>');
    const types = groups.map(g => '<div class="rk-ty lv-' + g.risks[0].level.k + '"><b>' + esc(g.name) + '</b><span>' + g.risks.length + '</span><span class="rk-lv">' + esc(g.risks[0].level.t) + '</span></div>').join('');
    const register = groups.map(g => '<section class="rk-g"><h3>' + esc(g.name) + ' <small>' + g.risks.length + '</small></h3>' + g.risks.map(riskBlock).join('') + '</section>').join('') || '<p class="empty">' + L('No risks found.', 'لم يتم العثور على مخاطر.') + '</p>';
    const hid = hidden.length ? '<label class="field check" style="padding:0;margin-top:10px"><input type="checkbox" id="showHiddenRisks"' + (showHiddenRisks ? ' checked' : '') + '>' +
      L('Show hidden risks', 'إظهار المخاطر المخفية') + ' (' + hidden.length + ')</label>' + (showHiddenRisks ? hidden.map(riskBlock).join('') : '') : '';
    return '<div class="grid-2">' + card(L('Company profile', 'ملف الشركة'), profile, '', L('Risks come from your numbers, your industry and your company size. Change these to update them.', 'تأتي المخاطر من أرقامك ونشاطك وحجم شركتك. غيّر هذه البيانات لتحديثها.')) +
      card(L('Types of risk', 'أنواع المخاطر'), '<div class="rk-types">' + types + '</div>', '', L('How many risks of each type were found, and the most serious level in each. ' + planned + ' of ' + shown.length + ' have a way to avoid them written down.',
        'عدد المخاطر من كل نوع وأعلى مستوى فيه. كُتبت طريقة التجنب لعدد ' + planned + ' من ' + shown.length + '.')) + '</div>' +
      card(L('Risks and how to avoid them', 'المخاطر وكيفية تجنبها'), register + hid, '<button class="small" data-riskadd="1">' + L('+ Add your own risk', '+ إضافة خطر خاص بك') + '</button>',
        L('Grouped by type, most serious first. Grey text is a suggestion — “Use the suggestion” copies it in for you to edit.',
          'مجمّعة حسب النوع، والأخطر أولًا. النص الرمادي مقترح — «استخدام المقترح» ينسخه لتعدّله.'));
  }

  // ------------------------------------------------------------ TEST AN IDEA (js/plan.js)
  function tabIdea() {
    const q = state.idea || {}, unit = { money: cur(), units: L('sales', 'عملية بيع'), months: L('months', 'شهر'), '%': '%' };
    const row = (id, label, help, input) => '<label class="q-row"' + (id ? ' for="' + id + '"' : '') + '><span class="q-t"><b>' + esc(label) + '</b><small>' + esc(help) + '</small></span><span class="q-in">' + input + '</span></label>';
    const form = SVPlan.QUESTIONS().map(x => row('q_' + x[0], x[1], x[2], '<input id="q_' + x[0] + '" data-p="idea.' + x[0] + '" data-t="' + (x[3] === 'text' ? 's" dir="auto' : 'n" inputmode="decimal') + '" value="' + esc(x[3] === 'text' ? q[x[0]] || '' : disp(q[x[0]])) + '">' + (unit[x[3]] ? '<span class="u">' + esc(unit[x[3]]) + '</span>' : ''))).join('') +
      row('', L('Who has confirmed they will buy?', 'من أكد أنه سيشتري؟'), L('Real customers count more than opinions.', 'العملاء الحقيقيون أهم من الآراء.'), select('idea.proof', null, q.proof || '', SVPlan.PROOF())) +
      row('', L('Kind of business', 'نوع النشاط'), L('Adds the usual risks of that trade.', 'يضيف المخاطر المعتادة لهذا النشاط.'), select('idea.industry', null, q.industry || '', SVRisks.INDUSTRIES()));
    return '<div class="idea-2">' + card(L('Your idea', 'فكرتك'), form, '<button class="small" data-cmd="ideaExample">' + L('Fill in an example', 'املأ بمثال') + '</button><button class="small" data-cmd="ideaClear">' + L('Clear', 'مسح') + '</button>', L('Rough figures are fine. Your current model does not change until you press “Build my forecast”.', 'الأرقام التقريبية كافية. لن يتغير نموذجك الحالي حتى تضغط «ابنِ توقعاتي».')) +
      '<div id="ideaOut">' + ideaOut() + '</div></div>';
  }
  function ideaOut() {
    const j = SVPlan.judge(state.idea);
    if (!j) return card(L('The answer', 'النتيجة'), '<p class="empty">' + L('Type the price, the direct cost, the sales a month and the running costs to see the answer.', 'اكتب السعر والتكلفة المباشرة والمبيعات الشهرية والمصروفات لترى النتيجة.') + '</p>');
    const V = { go: ['good', L('The numbers work', 'الأرقام مشجعة')], fix: ['mid', L('Possible, after some changes', 'ممكنة بعد بعض التعديلات')], no: ['bad', L('It loses money as planned', 'تخسر بالشكل الحالي')] }[j.verdict];
    const fig = (k, v, bad) => '<div class="tile2"><small>' + k + '</small><b' + (bad ? ' class="bad"' : '') + '>' + v + '</b></div>';
    return card(L('The answer', 'النتيجة'), '<div class="verdict ' + V[0] + '"><span class="score">' + j.score + '<small>/100</small></span><b>' + V[1] + '</b></div><div class="tiles2">' +
      fig(L('Profit a month, once running', 'الربح الشهري بعد الاستقرار'), amt(j.month), j.month < 0) + fig(L('Sales needed to break even', 'المبيعات اللازمة للتعادل'), isFinite(j.need) ? fmtN(j.need) + L(' a month', ' شهريًا') : '–') + fig(L('Lowest cash in year one', 'أدنى نقد في السنة الأولى'), amt(j.low), j.low < 0) + '</div>' +
      '<h3 class="mini-h">' + L('Cash at the end of each month in year one', 'النقد في نهاية كل شهر من السنة الأولى') + '</h3><div class="chart" id="chIdea"></div>' +
      '<ul class="signals">' + j.signals.map(s => '<li class="s' + s.lv + '"><i aria-hidden="true">' + ['✕', '!', '✓'][s.lv] + '</i><div><b>' + esc(s.t) + '</b><p>' + esc(s.d) + '</p></div></li>').join('') + '</ul>' +
      (j.todo.length ? '<h3 class="mini-h">' + L('What to do first', 'ما الذي تفعله أولًا') + '</h3><ol class="todo">' + j.todo.map(s => '<li>' + esc(s.todo) + '</li>').join('') + '</ol>' : '') +
      '<p class="hint">' + L('The score weighs the five points above. It is a quick guide from your own figures, before tax and loans, not a promise.', 'تجمع الدرجة النقاط الخمس أعلاه. هي دليل سريع من أرقامك قبل الضريبة والقروض وليست ضمانًا.') + '</p><button class="primary wide" data-cmd="ideaModel">' + L('Build my forecast from this', 'ابنِ توقعاتي من هذه الإجابات') + '</button>');
  }
  function afterIdea() {
    const j = SVPlan.judge(state.idea); if (!j || !$('chIdea')) return;
    C.divergingBars($('chIdea'), j.path.map((_, k) => String(k + 1)), j.path, fmtN, { pos: cssVar('--series-1'), neg: cssVar('--neg') });
  }
  function refreshIdea() { if ($('ideaOut')) { $('ideaOut').innerHTML = ideaOut(); afterIdea(); } }

  // ------------------------------------------------------------ BUSINESS PLAN
  function tabPlan() {
    const pr = SVPlan.progress(state), any = res.V.sales.some(v => v > 0);
    const head = '<div class="plan-p"><div class="plan-b"><i style="width:' + pr.done / pr.of * 100 + '%"></i></div><b>' + L(pr.done + ' of ' + pr.of + ' written', 'كُتب ' + pr.done + ' من ' + pr.of) + '</b></div>';
    const secs = SVPlan.SECTIONS().map((s, k) => '<label class="plan-s"><span class="plan-n' + (SVPlan.written(state, s[0]) ? ' ok' : '') + '">' + (SVPlan.written(state, s[0]) ? '✓' : k + 1) + '</span><span class="plan-c"><b>' + esc(s[1]) + '</b><small>' + esc(s[2]) + '</small><textarea dir="auto" rows="3" data-p="plan.' + s[0] + '" data-t="s" placeholder="' + esc(s[3]) + '">' + esc((state.plan || {})[s[0]] || '') + '</textarea></span></label>').join('');
    return card(L('Your plan', 'خطتك'), head + secs, '', L('Two or three sentences each are enough. Grey text is an example.', 'تكفي جملتان أو ثلاث لكل قسم. النص الرمادي مثال.')) +
      card(L('The financial part, from your forecast', 'الجزء المالي من توقعاتك'), any ? SVReport.story(state, res).map(p => '<p class="story">' + p + '</p>').join('') : '<p class="empty">' + L('Type your numbers or test an idea first.', 'أدخل أرقامك أو اختبر فكرة أولًا.') + '</p>',
        '<button class="primary" data-cmd="pdf">' + L('Print the plan (PDF)', 'اطبع الخطة (PDF)') + '</button>');
  }

  // ------------------------------------------------------------ MONTHLY CASH (js/months.js)
  let monthK = 0;
  function tabMonths() {
    if (!res.V.sales.some(v => v > 0)) return card(TITLES.months, '<p class="empty">' + L('Type your numbers or test an idea first.', 'أدخل أرقامك أو اختبر فكرة أولًا.') + '</p>');
    monthK = Math.min(monthK, res.P - 1);
    const c = SVMonths.build(state, res, monthK), nm = SVMonths.NAMES(), se = SVMonths.season(state), better = SVMonths.betterBuy(state, res, monthK);
    const months = nm.map((x, m) => [m + 1, x]), has = k => c.rows.some(r => r.key === k), sum = a => a.reduce((x, y) => x + y, 0);
    const when = (k, label, help) => '<label class="field">' + label + select('monthly.' + k, null, c.at[k], months, label) + '<small>' + help + '</small></label>';
    const note = c.short
      ? '<div class="callout bad"><b class="i">!</b><div>' + L('Cash runs out in ' + nm[c.end.findIndex(x => x < -0.5)] + ' ' + c.year + '. At the worst point, ' + nm[c.lowAt] + ', ' + amt(-c.low) + ' is missing.', 'ينفد النقد في ' + nm[c.end.findIndex(x => x < -0.5)] + ' ' + c.year + '. وفي أسوأ نقطة، ' + nm[c.lowAt] + '، ينقص ' + amt(-c.low) + '.') +
        (c.yearEnd >= 0 ? ' ' + L('The year still ends with ' + amt(c.yearEnd) + ', so the yearly view hides this.', 'ومع ذلك تنتهي السنة برصيد ' + amt(c.yearEnd) + '، لذلك لا يظهر هذا في العرض السنوي.') : '') +
        (better ? ' <button class="small fix" data-buymonth="' + better + '">' + L('Buy the equipment in ' + nm[better - 1] + ' instead', 'اشترِ المعدات في ' + nm[better - 1] + ' بدلًا من ذلك') + '</button>' : '') + '</div></div>'
      : '<div class="callout ok"><b class="i">✓</b><div>' + L('Cash stays above zero every month of ' + c.year + '. The tightest is ' + nm[c.lowAt] + ', with ' + amt(c.low) + '.', 'يبقى النقد فوق الصفر في كل شهور ' + c.year + '. وأضيقها ' + nm[c.lowAt] + ' برصيد ' + amt(c.low) + '.') + '</div></div>';
    const yearSel = '<select id="monthYear" aria-label="' + L('Year', 'السنة') + '">' + projIdx().map((i, k) => '<option value="' + k + '"' + (k === monthK ? ' selected' : '') + '>' + res.years[i] + '</option>').join('') + '</select>';
    const row = (lbl, a, cls, total) => '<tr class="' + (cls || '') + '"><td>' + esc(lbl) + '</td>' + a.map(v => '<td' + numCls(v) + '>' + fmtN(v) + '</td>').join('') + '<td' + (total == null ? '' : numCls(total)) + '>' + (total == null ? '' : fmtN(total)) + '</td></tr>';
    const table = '<div class="table-wrap"><table class="fin month-t"><thead><tr><th>(' + esc(unitsTxt()) + ')</th>' + nm.map(x => '<th>' + x + '</th>').join('') + '<th>' + c.year + '</th></tr></thead><tbody>' +
      '<tr><td>' + L('How busy the month is (100 = normal)', 'نشاط الشهر (100 = عادي)') + '</td>' + se.map((v, m) => '<td>' + cell('monthly.season', m, v, { label: L('How busy: ', 'النشاط: ') + nm[m] }) + '</td>').join('') + '<td></td></tr>' +
      row(L('Sales made', 'المبيعات'), c.sales, 'calc', sum(c.sales)) + '<tr class="section"><td colspan="14">' + L('Cash in and out', 'النقد الداخل والخارج') + '</td></tr>' +
      row(L('Cash at the start', 'النقد في البداية'), [c.start].concat(c.end.slice(0, 11)), 'calc', c.start) + c.rows.map(r => row(r.t, r.v, '', sum(r.v))).join('') + row(L('Cash at the end of the month', 'النقد في نهاية الشهر'), c.end, 'grand', c.end[11]) + '</tbody></table></div>';
    const asks = (has('equipment') ? when('buy', L('Equipment is paid for in', 'دفع ثمن المعدات في'), L('Everything on the Equipment page for that year.', 'كل ما في صفحة المعدات لتلك السنة.')) : '') + (has('loans') ? when('loan', L('New loans arrive in', 'استلام القروض الجديدة في'), L('From the Loans & cash page.', 'من صفحة القروض والنقد.')) : '') +
      (res.V.taxPayable[res.H + monthK - 1] > 0.5 ? when('tax', L('Last year’s tax is paid in', 'سداد ضريبة السنة السابقة في'), L('The rest is paid evenly.', 'ويُدفع الباقي بالتساوي.')) : '');
    return note + card(L('Cash at the end of each month', 'النقد في نهاية كل شهر'), '<div class="chart" id="chMonths"></div>', yearSel) +
      (asks ? card(L('When does it happen?', 'متى يحدث ذلك؟'), '<div class="fields">' + asks + '</div>', '', L('These months apply to every forecast year.', 'تُطبق هذه الشهور على كل سنوات التوقع.')) : '') +
      card(L('Month by month', 'شهرًا بشهر'), table, '<button class="small" data-cmd="monthReset">' + L('Start again', 'ابدأ من جديد') + '</button>',
        L('Raise the first row for busy months (150 = half as much again) and lower it for quiet ones; the year’s total sales stay the same. Running costs, interest, repayments and withdrawals are spread evenly.', 'ارفع الصف الأول للشهور المزدحمة (150 = أكثر بمقدار النصف) واخفضه للهادئة؛ ويبقى إجمالي مبيعات السنة كما هو. وتُوزع المصروفات والفوائد والأقساط والمسحوبات بالتساوي.') +
        (c.ramp > 1 ? ' ' + L('In the first year sales climb to their full level over ' + c.ramp + ' months, as in your idea test.', 'في السنة الأولى ترتفع المبيعات إلى مستواها الكامل خلال ' + c.ramp + ' شهرًا كما في اختبار الفكرة.') : '') + ' ' +
        L('December matches the yearly forecast. Swings within a month are not shown, so keep a cushion.', 'يطابق ديسمبر التوقع السنوي. لا تظهر التقلبات داخل الشهر، فاحتفظ باحتياطي.'));
  }
  function afterMonths() {
    if (!$('chMonths')) return;
    C.divergingBars($('chMonths'), SVMonths.NAMES(), SVMonths.build(state, res, monthK).end, fmtN, { pos: cssVar('--series-1'), neg: cssVar('--neg') });
  }

  // ------------------------------------------------------------ SCENARIOS
  function tabScenarios() {
    if (!res.V.sales.some(v => v > 0)) return card(TITLES.scenarios, '<p class="empty">' + L('Type your numbers or test an idea first.', 'أدخل أرقامك أو اختبر فكرة أولًا.') + '</p>');
    const S = SVPlan.scenarios(state, res), W = ['low', 'base', 'high'], y0 = res.years[res.H], y1 = res.years[res.N - 1], n = res.P - 1;
    const names = { low: L('If things go worse', 'إذا ساءت الأمور'), base: L('Your forecast', 'توقعاتك'), high: L('If things go better', 'إذا تحسنت الأمور') };
    const ask = [['volume', L('Quantity sold', 'الكمية المباعة'), '%'], ['price', L('Prices', 'الأسعار'), '%'], ['direct', L('Direct costs', 'التكاليف المباشرة'), '%'], ['running', L('Running costs', 'المصروفات التشغيلية'), '%'], ['late', L('Customers pay later by', 'تأخر سداد العملاء'), L('days', 'يوم')]];
    const inp = { low: SVPlan.scenIn(state, 'low'), high: SVPlan.scenIn(state, 'high') };
    const cell2 = (w, x) => (w === 'base' ? '<td class="dm">–</td>' : '<td><span class="sc-in"><input class="cell" data-p="scen.' + w + '.' + x[0] + '" data-t="n" inputmode="decimal" value="' + esc(disp(inp[w][x[0]])) + '" aria-label="' + esc(x[1] + ' · ' + names[w]) + '"><span class="u">' + x[2] + '</span></span></td>');
    const out = (lbl, f) => '<tr><td>' + lbl + '</td>' + W.map(w => { const v = f(S[w]); return '<td' + (v < 0 ? ' class="neg"' : '') + '><b>' + amt(v) + '</b></td>'; }).join('') + '</tr>';
    const sec = x => '<tr class="section"><td colspan="4">' + x + '</td></tr>';
    const low = S.low.low < -0.5
      ? '<div class="callout bad"><b class="i">!</b><div>' + L('If things go worse, cash runs short by ' + amt(-S.low.low) + ' in ' + S.low.lowYear + '. Agree an overdraft or cut spending before you need it.', 'إذا ساءت الأمور ينقص النقد بمقدار ' + amt(-S.low.low) + ' في ' + S.low.lowYear + '. اتفق على سحب على المكشوف أو خفّض الإنفاق قبل الحاجة إليه.') + '</div></div>'
      : '<div class="callout ok"><b class="i">✓</b><div>' + L('Even if things go worse, the business does not run out of cash at any year end.', 'حتى إذا ساءت الأمور، لا ينفد النقد في نهاية أي سنة.') + '</div></div>';
    return low + card(L('Side by side', 'جنبًا إلى جنب'), '<div class="table-wrap"><table class="fin scen-t"><thead><tr><th></th>' + W.map(w => '<th>' + names[w] + '</th>').join('') + '</tr></thead><tbody>' +
      sec(L('What changes, compared with your forecast', 'ما الذي يتغير مقارنة بتوقعاتك')) + ask.map(x => '<tr><td>' + x[1] + '</td>' + W.map(w => cell2(w, x)).join('') + '</tr>').join('') +
      sec(L('What happens', 'ما الذي يحدث')) + out(L('Sales in ' + y0, 'المبيعات في ' + y0), s => s.sales[0]) + out(L('Profit in ' + y0, 'الربح في ' + y0), s => s.profit[0]) + (n ? out(L('Profit in ' + y1, 'الربح في ' + y1), s => s.profit[n]) : '') +
      out(L('Lowest year-end cash', 'أدنى نقد في نهاية سنة'), s => s.low) + out(L('Business value today', 'قيمة الشركة اليوم'), s => s.value) + '</tbody></table></div>', '<button class="small" data-cmd="scenReset">' + L('Use the usual values', 'استخدم القيم المعتادة') + '</button>',
      L('Type a minus for a fall: −20 means 20% less. Each change applies to every forecast year. Costs set as a % of revenue stay at the same amount when sales change. Your forecast itself is not changed.', 'اكتب سالبًا للانخفاض: −20 تعني أقل بنسبة 20%. يُطبق كل تغيير على كل سنوات التوقع. وتبقى التكاليف المحددة كنسبة من الإيرادات بنفس المبلغ عند تغير المبيعات. ولا تتغير توقعاتك نفسها.')) +
      card(L('Profit after tax, year by year', 'الربح بعد الضريبة سنة بسنة'), '<div class="chart" id="chScen"></div>', '<div class="legend" id="lgScen"></div>');
  }
  function afterScenarios() {
    if (!$('chScen')) return;
    const S = SVPlan.scenarios(state, res), col = { low: cssVar('--series-2'), base: cssVar('--series-3'), high: cssVar('--series-1') }, nm = { low: L('Worse', 'أسوأ'), base: L('Your forecast', 'توقعاتك'), high: L('Better', 'أفضل') }, W = ['low', 'base', 'high'];
    $('lgScen').innerHTML = W.map(w => '<span><i style="background:' + col[w] + '"></i>' + nm[w] + '</span>').join('');
    C.groupedBars($('chScen'), projIdx().map(i => String(res.years[i])), W.map(w => ({ name: nm[w], values: S[w].profit, color: col[w] })), fmtN, 0);
  }

  // ------------------------------------------------------------ NUMBER CHECKS (js/checks.js)
  let issues = [], badText = {};
  const cellKey = (p, i) => p + '|' + (i == null ? '' : i);
  function findIssues() {
    Object.keys(badText).forEach(k => { const b = badText[k], w = walk(b.p, false); if (/#/.test(b.p) && !w) delete badText[k]; }); // its row was removed
    issues = Object.keys(badText).map(k => ({ id: 'text|' + k, sev: 'bad', page: badText[k].page, p: badText[k].p, i: badText[k].i, text: badText[k].text, msg: L('“' + badText[k].text + '” was not used. ', 'لم يُستخدم «' + badText[k].text + '». ') + badText[k].msg })).concat(SVChecks.list(state, res));
  }
  const findCell = x => view.querySelector('[data-p="' + CSS.escape(x.p) + '"][data-i="' + x.i + '"]') || view.querySelector('[data-p="' + CSS.escape(x.p) + '"]:not([data-i])');
  /** Colour the cells that need a look: red = wrong, amber = unusual. */
  function markCells() {
    view.querySelectorAll('.num-bad, .num-warn').forEach(el => { el.classList.remove('num-bad', 'num-warn'); el.removeAttribute('aria-invalid'); el.removeAttribute('title'); delete el.dataset.issue; });
    issues.forEach(x => {
      if (x.page !== tab || x.id.indexOf('balance|') === 0) return;
      const el = findCell(x); if (!el || el.dataset.issue) return;
      el.classList.add(x.sev === 'bad' ? 'num-bad' : 'num-warn'); el.dataset.issue = x.id; el.title = x.msg; el.setAttribute('aria-invalid', 'true');
      if (x.text != null && document.activeElement !== el) el.value = x.text;
    });
    showTip();
  }
  const issueButtons = (x, show) => (show ? '<button class="small" data-chk="show" data-id="' + esc(x.id) + '">' + L('Show me', 'أرني') + '</button>' : '') +
    (x.fix != null ? '<button class="small fix" data-chk="fix" data-id="' + esc(x.id) + '">' + L('Change to ', 'غيّر إلى ') + disp(x.fix) + '</button>' : '') +
    (x.sev === 'warn' ? '<button class="small" data-chk="ok" data-id="' + esc(x.id) + '">' + L('It is right', 'الرقم صحيح') + '</button>' : '');
  /** On the pages where numbers are typed: a way out of the example company. */
  function exampleNote() {
    if (['dashboard', 'spread'].indexOf(tab) < 0 || !/\(fictional\)|\(بيانات وهمية\)/.test(state.meta.company || '')) return '';
    return '<div class="callout info ex-note"><div>' + L('You are looking at an example company.', 'أنت تشاهد شركة تجريبية.') + '</div><span class="chk-b"><button class="small" data-tab="idea">' + L('I have a new idea', 'لدي فكرة جديدة') + '</button><button class="small fix" data-cmd="blank">' + L('Use my own numbers', 'استخدم أرقامي') + '</button></span></div>';
  }
  /** The numbers to check: everything on the dashboard, only this page's elsewhere. */
  function checkPanel() {
    const list = tab === 'dashboard' ? issues : issues.filter(x => x.page === tab);
    if (!list.length) return '';
    return '<section class="chk"><h2>' + L(list.length === 1 ? 'One number to check' : list.length + ' numbers to check', 'أرقام تحتاج مراجعة: ' + list.length) + '</h2><ul>' +
      list.slice(0, 6).map(x => '<li class="' + x.sev + '"><i aria-hidden="true">' + (x.sev === 'bad' ? '✕' : '!') + '</i><span>' + esc(x.msg) + '</span><span class="chk-b">' + issueButtons(x, true) + '</span></li>').join('') + '</ul>' +
      (list.length > 6 ? '<p class="hint">' + L('and ' + (list.length - 6) + ' more, marked on their pages.', 'و' + (list.length - 6) + ' أخرى محددة في صفحاتها.') + '</p>' : '') + '</section>';
  }
  function checkAction(what, id) {
    const x = issues.find(y => y.id === id); if (!x) return;
    if (what === 'show') {
      if (x.page === 'assume' && assumeMode === 'simple' && !(tab === 'assume' && findCell(x)) && !KEY_DRIVERS.some(d => x.p === 'assume.' + d[0] + '.values')) assumeMode = 'detailed';
      if (tab !== x.page) go(x.page);
      if (!findCell(x) && x.page === 'spread') { showAllLines = true; renderTab(); }
      const el = x.id.indexOf('balance|') === 0 ? view.querySelectorAll('#spreadTable tr.check td')[x.i + 1] : findCell(x);
      if (el) { el.scrollIntoView({ block: 'center', inline: 'center' }); if (el.focus) el.focus({ preventScroll: true }); if (el.select) el.select(); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }
      return;
    }
    if (what === 'ok') { (state.meta.okChecks || (state.meta.okChecks = {}))[x.id] = String(x.value); changed(true); return; }
    const a = getP(x.p);
    // the same figure in every year is one entry on the simple page: correct all of them
    if (Array.isArray(a) && x.p.indexOf('assume.') === 0 && a.length > 1 && a.every(v => String(v) === String(a[x.i]))) setP(x.p, null, a.map(() => x.fix)); else setP(x.p, x.i, x.fix);
    if (document.activeElement) document.activeElement.blur();
    changed(true); toast(L('Changed to ' + disp(x.fix) + '.', 'تم التغيير إلى ' + disp(x.fix) + '.'), true);
  }
  // the explanation follows the cell being edited
  const tip = document.createElement('div'); tip.className = 'num-tip'; tip.hidden = true; tip.setAttribute('role', 'status'); document.body.appendChild(tip);
  function showTip() {
    const el = document.activeElement, x = el && el.dataset && el.dataset.issue && view.contains(el) ? issues.find(y => y.id === el.dataset.issue) : null;
    tip.hidden = !x; if (!x) return;
    tip.className = 'num-tip ' + x.sev; tip.innerHTML = '<span>' + esc(x.msg) + '</span>' + (x.fix != null || x.sev === 'warn' ? '<span class="chk-b">' + issueButtons(x) + '</span>' : '');
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    tip.style.top = (r.bottom + h + 14 > innerHeight ? r.top - h - 8 : r.bottom + 8) + 'px';
  }
  tip.addEventListener('pointerdown', e => e.preventDefault()); // keep the cell focused while its fix is pressed
  document.addEventListener('focusin', showTip); document.addEventListener('focusout', () => setTimeout(showTip, 0));
  window.addEventListener('scroll', showTip, { passive: true, capture: true });

  /** A figure typed straight into a statement. */
  function editStatement(el) {
    const key = el.dataset.ed, i = +el.dataset.i, r = SVChecks.parse(el.value), name = t(by()[key].label) + ' ' + res.years[i];
    if (!r.ok) { toast(L('“' + el.value + '” was not used. ', 'لم يُستخدم «' + el.value + '». ') + r.msg); setTimeout(renderTab, 0); return; }
    const done = SVChecks.setLine(state, key, i, r.value);
    scheduleSave(); commit(); res = SV.run(state); findIssues(); renderKPIs(); setTimeout(renderTab, 0);
    toast(done ? L(name + ' updated.', 'تم تحديث ' + name + '.') : L(name + ' cannot reach that figure, so it was left as it was.', 'لا يمكن أن يصل ' + name + ' إلى هذا الرقم، فبقي كما هو.'), done);
  }

  // ------------------------------------------------------------ undo / redo
  let undoS = [], redoS = [], lastSnap = JSON.stringify(state);
  function commit() {
    const now = JSON.stringify(state); if (now === lastSnap) return;
    undoS.push(lastSnap); if (undoS.length > 60) undoS.shift();
    redoS.length = 0; lastSnap = now; historyButtons();
  }
  function stepHistory(from, to) {
    if (from === undoS) commit();
    if (!from.length) return;
    to.push(lastSnap); lastSnap = from.pop(); state = JSON.parse(lastSnap); badText = {}; growUndo = null;
    if (document.activeElement) document.activeElement.blur();
    pending = false; scheduleSave(); recalc(); historyButtons();
  }
  function historyButtons() { document.querySelectorAll('[data-cmd="undo"]').forEach(b => { b.disabled = !undoS.length; }); document.querySelectorAll('[data-cmd="redo"]').forEach(b => { b.disabled = !redoS.length; }); }
  document.addEventListener('keydown', e => {
    const k = e.key.toLowerCase(); if (!(e.ctrlKey || e.metaKey) || (k !== 'z' && k !== 'y')) return;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox' && (!view.contains(a) || a.value !== a.defaultValue)) return; // still typing: the browser undoes the letters
    e.preventDefault(); if (k === 'y' || e.shiftKey) stepHistory(redoS, undoS); else stepHistory(undoS, redoS);
  });
  let toastT = null;
  function toast(msg, undo) {
    let el = $('toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button data-cmd="undo">' + L('Undo', 'تراجع') + '</button>' : ''); el.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 6000);
  }

  // ------------------------------------------------------------ page chrome
  const ORDER = ['dashboard', 'idea', 'plan', 'spread', 'assume', 'segments', 'fixed', 'debt', 'months', 'statements', 'ratios', 'valuation', 'scenarios', 'risks', 'grow'];
  const INPUT_PAGES = { assume: 1, segments: 1, fixed: 1, debt: 1 };
  const TITLES = {
    months: L('Monthly cash', 'النقد الشهري'), idea: L('Test an idea', 'اختبر فكرتك'), plan: L('Business plan', 'خطة العمل'), scenarios: L('Scenarios', 'السيناريوهات'),
    dashboard: L('Dashboard', 'لوحة المتابعة'), spread: L('Past results', 'النتائج السابقة'), assume: L('Forecast', 'التوقعات'), segments: L('Products', 'المنتجات'), fixed: L('Equipment', 'المعدات'), debt: L('Loans & cash', 'القروض والنقد'),
    statements: L('Financial statements', 'القوائم المالية'), ratios: L('Key ratios', 'المؤشرات المالية'), valuation: L('Business value', 'قيمة الشركة'), risks: L('Risks', 'المخاطر'), grow: L('Growth plan', 'خطة النمو')
  };
  const stepTag = (n, opt) => L('Step ' + n + ' of 5' + (opt ? ' · optional' : ''), 'الخطوة ' + n + ' من 5' + (opt ? ' · اختيارية' : ''));
  const PAGES = {
    dashboard: ['', L('How is the business doing?', 'كيف حال الشركة؟'), L('Your business at a glance, once your numbers are in.', 'شركتك في لمحة، بعد إدخال أرقامك.')],
    idea: ['', TITLES.idea, L('A few questions about a new business or product. See if it can make money before you spend on it.', 'أسئلة قليلة عن مشروع أو منتج جديد. اعرف هل يمكن أن يربح قبل أن تنفق عليه.')],
    plan: ['', TITLES.plan, L('Write the plan one short answer at a time. The figures come from your forecast.', 'اكتب الخطة إجابة قصيرة في كل مرة. وتأتي الأرقام من توقعاتك.')],
    months: ['', TITLES.months, L('See the months when cash is tight, even if the year as a whole looks fine.', 'اعرف الشهور التي يضيق فيها النقد، حتى لو بدت السنة كلها جيدة.')],
    scenarios: ['', TITLES.scenarios, L('What happens to profit and cash if things go worse, or better, than planned.', 'ماذا يحدث للربح والنقد إذا سارت الأمور أسوأ أو أفضل من المخطط.')],
    spread: [stepTag(1), TITLES.spread, L('What the business sold, spent, owned and owed in the last years.', 'ما باعته الشركة وأنفقته وما تملكه وما عليها في السنوات السابقة.')],
    assume: [stepTag(2), TITLES.assume, L('What do you expect in the coming years? One number for each question is enough.', 'ماذا تتوقع في السنوات القادمة؟ يكفي رقم واحد لكل سؤال.')],
    segments: [stepTag(3, 1), TITLES.segments, L('Forecast sales as quantity × price for each product. Skip this if one total is enough.', 'توقع المبيعات بالكمية × السعر لكل منتج. تجاوز هذه الخطوة إذا كان إجمالي واحد يكفيك.')],
    fixed: [stepTag(4), TITLES.fixed, L('Machines, vehicles, furniture or a shop you plan to buy.', 'ماكينات أو سيارات أو أثاث أو محل تخطط لشرائه.')],
    debt: [stepTag(5), TITLES.debt, L('Loans you have or plan to take, and whether cash is enough each year.', 'القروض الحالية والمخطط لها، وهل يكفي النقد كل سنة.')],
    statements: ['', TITLES.statements, L('The three reports a bank or accountant asks for, filled in from your numbers.', 'القوائم الثلاث التي يطلبها البنك أو المحاسب، مملوءة من أرقامك.')],
    ratios: ['', TITLES.ratios, L('How healthy the business is, with a short meaning under each figure.', 'مدى صحة وضع الشركة، مع شرح قصير أسفل كل رقم.')],
    valuation: ['', TITLES.valuation, L('What the business is worth today, based on the cash it is expected to earn.', 'قيمة الشركة اليوم بناءً على النقد الذي يُتوقع أن تكسبه.')],
    risks: ['', TITLES.risks, L('Risks found from your numbers, your industry and your size, by type, with how to avoid each one.', 'مخاطر مستخرجة من أرقامك ونشاطك وحجم شركتك، حسب النوع، مع كيفية تجنب كل منها.')],
    grow: ['', TITLES.grow, L('Your next step, and which improvements bring in the most money.', 'خطوتك التالية، والتحسينات التي تجلب أكبر عائد.')]
  };
  function pageHeader() {
    const p = PAGES[tab] || PAGES.dashboard;
    return '<div class="page-h"><div class="t">' + (p[0] ? '<div class="step-tag">' + esc(p[0]) + '</div>' : '') + '<h1>' + esc(p[1]) + '</h1><p>' + esc(p[2]) + '</p></div></div>';
  }
  function pageFooter() {
    const k = ORDER.indexOf(tab), prev = ORDER[k - 1], next = ORDER[k + 1];
    return '<div class="page-f"><div>' + (prev ? '<button data-tab="' + prev + '"><span class="arr" aria-hidden="true">←</span> ' + esc(TITLES[prev]) + '</button>' : '') + '</div><div>' +
      (next ? '<button class="primary" data-tab="' + next + '">' + L('Next: ', 'التالي: ') + esc(TITLES[next]) + ' <span class="arr" aria-hidden="true">→</span></button>' : '<button class="primary" data-cmd="pdf">Create PDF report</button>') + '</div></div>';
  }

  // ------------------------------------------------------------ PDF report dialog
  let reportOpts = Object.assign({}, SVReport.DEFAULTS);
  try { Object.assign(reportOpts, JSON.parse(localStorage.getItem('sv:report') || '{}')); } catch (e) { /* ignore */ }
  const SECTIONS_PDF = [['summary', 'Summary & charts'], ['plan', TITLES.plan], ['assumptions', 'Forecast assumptions'], ['is', 'Income statement'], ['bs', 'Balance sheet'], ['cf', 'Cash flow'], ['months', TITLES.months], ['ratios', L('Key ratios', 'المؤشرات المالية')], ['valuation', L('Business value', 'قيمة الشركة')], ['risks', 'Risks and how to avoid them'], ['grow', L('Growth plan', 'خطة النمو')], ['glossary', 'Glossary & method notes']];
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
  const TABS = { months: [tabMonths, afterMonths], idea: [tabIdea, afterIdea], plan: [tabPlan], scenarios: [tabScenarios, afterScenarios], dashboard: [tabDashboard, afterDashboard], grow: [tabGrow], spread: [tabSpread], assume: [tabAssume], segments: [tabSegments], fixed: [tabFixed], debt: [tabDebt], statements: [tabStatements], ratios: [tabRatios], valuation: [tabValuation], risks: [tabRisks] };
  function renderTab() {
    const a = document.activeElement;
    let keep = null;
    if (a && a.dataset && a.dataset.ed && view.contains(a)) keep = { ed: a.dataset.ed, i: a.dataset.i };
    else if (a && a.dataset && a.dataset.p && view.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.type !== 'checkbox') {
      keep = { p: a.dataset.p, i: a.dataset.i, v: a.value, s: a.selectionStart, e: a.selectionEnd };
    }
    const scrolls = Array.from(view.querySelectorAll('.table-wrap')).map(w => [w.scrollLeft, w.scrollTop]);
    const t = TABS[tab] || TABS.dashboard, any = res.V.sales.some(v => v > 0);
    $('kpis').hidden = !INPUT_PAGES[tab] || !any;
    $('years').hidden = !INPUT_PAGES[tab] || !any;
    view.innerHTML = (tab === 'dashboard' && any ? dashHeader() : pageHeader()) + exampleNote() + checkPanel() + t[0]() + pageFooter();
    if (t[1]) t[1]();
    markCells();
    view.querySelectorAll('.table-wrap').forEach((w, k) => { if (scrolls[k]) { w.scrollLeft = scrolls[k][0]; w.scrollTop = scrolls[k][1]; } });
    if (keep && keep.ed) {
      const el = view.querySelector('[data-ed="' + CSS.escape(keep.ed) + '"][data-i="' + keep.i + '"]');
      if (el) { el.focus({ preventScroll: true }); el.select(); }
    } else if (keep) {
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
    res = SV.run(state); findIssues();
    if (document.activeElement !== $('company')) $('company').value = state.meta.company || '';
    renderKPIs();
    renderTab();
  }
  let saveT = null, pending = false;
  window.addEventListener('pagehide', () => { if (saveT) { clearTimeout(saveT); saveT = null; SVStore.save(state); } }); // an edit made just before leaving is kept
  function scheduleSave() {
    $('saveStatus').textContent = 'Saving…';
    clearTimeout(saveT);
    saveT = setTimeout(() => { saveT = null; $('saveStatus').textContent = SVStore.save(state) ? 'Saved' : 'Not saved (storage blocked)'; }, 400);
  }
  /** immediate: full recalc + redraw. Otherwise (typing in a cell): recalc and refresh the KPI strip now,
      redraw the tab when the cell is left (Enter / Tab / click elsewhere), so the caret is never disturbed. */
  function changed(immediate) {
    scheduleSave();
    if (immediate) { commit(); pending = false; recalc(); return; }
    res = SV.run(state); findIssues();
    renderKPIs(); markCells();
    if (tab === 'idea') refreshIdea();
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
  let editStart = null; // the figure a cell held when it was entered
  document.addEventListener('focusin', e => {
    const d = e.target.dataset;
    if (!d || !d.p || d.t !== 'n') return;
    const v = getP(d.p, d.all || d.i == null ? null : +d.i);
    editStart = { key: cellKey(d.p, d.i), val: Array.isArray(v) ? v.slice() : v == null ? '' : v };
  });
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'company') { state.meta.company = el.value; scheduleSave(); return; }
    if (!el.dataset || !el.dataset.p || el.tagName === 'SELECT' || el.type === 'checkbox') return;
    if (el.dataset.t === 'n') {
      const r = SVChecks.parse(el.value), key = cellKey(el.dataset.p, el.dataset.i);
      if (!r.ok) { badText[key] = { page: tab, p: el.dataset.p, i: el.dataset.i == null ? null : +el.dataset.i, text: el.value, msg: r.msg };
        if (editStart && editStart.key === key) setP(el.dataset.p, el.dataset.all || el.dataset.i == null ? null : +el.dataset.i, editStart.val); // back to the figure before this edit, not a half-typed one
        changed(false); return;
      }
      delete badText[key];
    }
    if (el.dataset.all) { const v = coerce(el); setP(el.dataset.p, null, new Array(res.P).fill(v)); } // simple view: same value every year
    else setP(el.dataset.p, el.dataset.i != null ? +el.dataset.i : null, coerce(el));
    changed(false);
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.dash) {
      const which = el.dataset.dash;
      if (which === 'vs') { dashVs = el.value; try { localStorage.setItem('sv:dashVs', dashVs); } catch (x) { /* ignore */ } renderTab(); } else setFocus(+el.value);
      const again = view.querySelector('[data-dash="' + which + '"]'); if (again) again.focus({ preventScroll: true });
      return;
    }
    if (el.id === 'monthYear') { monthK = +el.value; renderTab(); $('monthYear').focus({ preventScroll: true }); return; }
    if (el.id === 'hideEmpty') { hideEmpty = el.checked; renderTab(); return; }
    if (el.id === 'showAllLines') { showAllLines = el.checked; renderTab(); return; }
    if (el.id === 'showGrowth') { showGrowth = el.checked; renderTab(); return; }
    if (el.id === 'showHiddenRisks') { showHiddenRisks = el.checked; renderTab(); return; }
    if (el.closest && el.closest('.dialog')) return;
    if (el.id === 'importFile') return;
    if (el.id === 'company') { commit(); return; }
    if (el.dataset && el.dataset.ed) { editStatement(el); return; }
    if (!el.dataset || !el.dataset.p) return;
    if (el.tagName === 'SELECT' || el.type === 'checkbox') {
      setP(el.dataset.p, el.dataset.i != null ? +el.dataset.i : null, coerce(el));
      changed(true);
    } else {
      commit(); pending = true; flush(); // cell committed: redraw (focus moves to wherever the user went)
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
    }
    changed(true);
  }
  function listAt(path) { return path.split('.').reduce((o, k) => o[k], state); }

  document.addEventListener('click', e => {
    const menu = document.querySelector('details.menu');
    if (menu && menu.open && !e.target.closest('summary')) menu.open = false;
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; try { localStorage.setItem('sv:tab', tab); } catch (x) { /* ignore */ } renderTab(); window.scrollTo(0, 0); return; }
    if (b.dataset.dtab) { dashTab = b.dataset.dtab; try { localStorage.setItem('sv:dashTab', dashTab); } catch (x) { /* ignore */ } renderTab(); const on = view.querySelector('[data-dtab="' + dashTab + '"]'); if (on) on.focus({ preventScroll: true }); return; }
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
    if (b.dataset.growapply) { growUndo = JSON.stringify(state); state = SVGrow.apply(state, res); changed(true); return; }
    if (b.dataset.growundo) { if (growUndo) { state = JSON.parse(growUndo); growUndo = null; changed(true); } return; }
    if (b.dataset.riskadd) { const id = SVStore.uid('k'); (state.risks = state.risks || []).unshift({ id, title: '', cat: 'operational', avoid: '' }); changed(true); const t0 = view.querySelector('[data-p="risks.#' + id + '.title"]'); if (t0) { t0.scrollIntoView({ block: 'center' }); t0.focus(); } return; }
    if (b.dataset.riskdel) { state.risks = (state.risks || []).filter(r => r.id !== b.dataset.riskdel); changed(true); return; }
    if (b.dataset.riskoff) { const rr = state.riskResp || (state.riskResp = {}), s = rr[b.dataset.riskoff] || (rr[b.dataset.riskoff] = {}); s.off = !s.off; changed(true); return; }
    if (b.dataset.riskfill) {
      const r = SVRisks.all(state, res).find(x => x.key === b.dataset.riskfill); if (!r) return;
      const rr = state.riskResp || (state.riskResp = {}), s = rr[r.key] || (rr[r.key] = {});
      if (!s.avoid) s.avoid = r.sug;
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
    if (b.dataset.chk) { checkAction(b.dataset.chk, b.dataset.id); return; }
    const cmd = b.dataset.cmd;
    if (cmd === 'undo') { stepHistory(undoS, redoS); return; }
    if (cmd === 'redo') { stepHistory(redoS, undoS); return; }
    if (cmd === 'ideaExample') { state.idea = SVPlan.EXAMPLE(); changed(true); return; }
    if (cmd === 'ideaClear') { state.idea = {}; changed(true); return; }
    if (cmd === 'monthReset') { delete state.monthly; changed(true); return; }
    if (b.dataset.buymonth) { (state.monthly || (state.monthly = {})).buy = +b.dataset.buymonth; changed(true); return; }
    if (cmd === 'scenReset') { delete state.scen; changed(true); return; }
    if (cmd === 'ideaModel') {
      if (!SVPlan.judge(state.idea) || !confirm(L('Build a five-year forecast from these answers? It replaces the model that is open now. Undo brings it back.', 'بناء توقعات خمس سنوات من هذه الإجابات؟ ستحل محل النموذج المفتوح الآن، ويمكن استعادته بزر التراجع.'))) return;
      state = SVPlan.toModel(state, state.idea); growUndo = null; badText = {}; tab = 'dashboard'; dashTab = 'overview'; focusYear = null; changed(true); window.scrollTo(0, 0);
      toast(L('Your forecast is ready. Change any figure in the steps on the menu.', 'توقعاتك جاهزة. غيّر أي رقم من خطوات القائمة.')); return;
    }
    if (cmd === 'pdf') { openReportDialog(); return; }
    if (cmd === 'makePdf') { makePdf(); return; }
    if (cmd === 'demo' && confirm(L('Replace the current model with the fictional demo company?', 'استبدال النموذج الحالي بالشركة التجريبية الوهمية؟'))) { state = SVStore.demo(); growUndo = null; changed(true); }
    if (cmd === 'blank' && confirm(L('Start a new blank model? The current one is replaced (export it first to keep a copy).', 'بدء نموذج جديد فارغ؟ سيُستبدل النموذج الحالي (احفظه في ملف أولًا للاحتفاظ بنسخة).'))) { state = SVStore.blank(); growUndo = null; tab = 'spread'; changed(true); }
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
    block('INCOME STATEMENT', lines().filter(l => (l.st === 'is' || l.st === 'memo') && !hiddenLine(l.key)).map(l => [l.label, res.V[l.key]]));
    block('BALANCE SHEET', lines().filter(l => ['ca', 'fa', 'nca', 'cl', 'ncl', 'eq'].indexOf(l.st) >= 0 && !hiddenLine(l.key)).map(l => [l.label, res.V[l.key]]));
    block('CASH FLOW', CF_ROWS.map(r => [r[1], res.cf[r[0]]]));
    block('KPIS', KPI_GROUPS.reduce((acc, g) => acc.concat(g[1].map(r => [g[0] + ' - ' + r[1], res.ratios[r[0]]])), []));
    for (let k = 0; k < res.P; k++) {
      const c = SVMonths.build(state, res, k), line = (a, b) => out.push([q(a)].concat(b.map(n)).join(','));
      out.push([q('MONTHLY CASH ' + c.year)].concat(SVMonths.NAMES()).join(','));
      c.rows.forEach(r => line(r.t, r.v)); line(L('Cash at the end of the month', 'النقد في نهاية الشهر'), c.end); out.push('');
    }
    const d = res.dcf, pad = a => new Array(res.H).fill(NaN).concat(a);
    block('BUSINESS VALUE (forecast years)', [['Operating profit', pad(d.rows.ebit)], ['Tax on it', pad(d.rows.taxOnEbit)], ['Depreciation', pad(d.rows.da)], ['Equipment bought', pad(d.rows.capex)], ['Change in working capital', pad(d.rows.chgWC)], ['Cash the business earns', pad(d.rows.fcff)], ['Discount factor', pad(d.rows.factor)], ['Worth today', pad(d.rows.pv)]]);
    [['Required return', d.wacc], ['Later years, worth today', d.pvTV], ['The whole business', d.ev], ['Business value', d.bridge.equity]].forEach(r => out.push(q(r[0]) + ',' + n(r[1])));
    SVStore.download(slug() + '-model.csv', out.join('\r\n'), 'text/csv');
  }

  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(renderTab, 150); });
  // ------------------------------------------------------------ bridge for the Claude helper (js/assistant.js)
  function go(t) {
    tab = t; try { localStorage.setItem('sv:tab', tab); } catch (x) { /* ignore */ }
    view.classList.remove('enter'); renderTab(); void view.offsetWidth; view.classList.add('enter'); // fade the new page in
    window.scrollTo(0, 0);
  }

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

  // links from the home page: app.html#idea, app.html#plan …
  const fromHash = () => { const h = location.hash.slice(1); if (TABS[h]) { tab = h; return true; } return false; };
  fromHash();
  window.addEventListener('hashchange', () => { if (fromHash()) { renderTab(); window.scrollTo(0, 0); } });
  recalc(); historyButtons();
  if (location.hash === '#report') SVReport.open(state, res, Object.assign({}, reportOpts, { noPrint: true })); // headless PDF rendering
})();
