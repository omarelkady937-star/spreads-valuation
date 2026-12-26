/* Demo company (fictional numbers), blank template, persistence and file helpers. */
(function (root) {
  'use strict';
  const KEY = 'spreads-valuation:v1';
  let seq = 0;
  const uid = p => (p || 'x') + Date.now().toString(36) + (seq++).toString(36);
  const rep = (v, n) => new Array(n).fill(v);
  const L = (en, ar) => (root.SVI18n ? root.SVI18n.L(en, ar) : en); // names for new and demo models in the chosen language

  function baseState(H, P, firstYear) {
    return {
      version: 2,
      meta: { company: L('New company', 'شركة جديدة'), currency: 'LE', units: '', firstYear, histYears: H, projYears: P, mode: 'simple' },
      hist: { reOpening0: 0 },
      assume: {},
      useSegments: false,
      segments: [],
      fixedAssets: { additions: {}, disposals: { land: {}, building: {}, machinery: {}, other: {} } },
      debt: { existing: [], leases: [], revolver: { rate: 0, balance: [] }, newDebt: [] },
      covenants: [],
      valuation: { rf: 21, beta: 1, erp: 6.5, crp: 0, sizePrem: 0, costDebt: 20, taxRate: 22.5, debtWeight: 30,
        terminal: 'gordon', simpleRate: 25, growth: 8, exitMultiple: 6, midYear: true, addInvestments: true }
    };
  }

  /** Fictional small furniture workshop. History is generated so each balance sheet balances (cash is the balancing item). */
  function demo() {
    const H = 3, P = 5, s = baseState(H, P, new Date().getFullYear() - H);
    s.meta.company = L('Demo Furniture Workshop (fictional)', 'ورشة أثاث تجريبية (بيانات وهمية)');
    s.meta.industry = 'manufacturing';
    const sales = [4200000, 5000000, 5900000];
    const pct = (a, p) => a.map((x, i) => Math.round(x * (Array.isArray(p) ? p[i] : p)));
    const cogs = pct(sales, [0.63, 0.62, 0.61]);
    const h = s.hist;
    Object.assign(h, {
      sales, cogs, sga: pct(sales, [0.22, 0.21, 0.205]), depOpex: [110000, 125000, 140000],
      interest: [90000, 80000, 65000],
      ar: sales.map(x => Math.round(x * 40 / 365)), inventory: cogs.map(x => Math.round(x * 60 / 365)), otherCA: rep(30000, H),
      building: rep(400000, H), machinery: [900000, 1020000, 1150000],
      debtCurrent: rep(120000, H), debtNonCurrent: [360000, 240000, 120000],
      ap: cogs.map(x => Math.round(x * 35 / 365)), accruedExp: pct(sales, 0.012),
      common: rep(700000, H), reOpening0: 250000
    });
    let ad = 300000;
    h.accumDep = h.depOpex.map(d => (ad += d));
    // tax, then the owner's withdrawals, then cash as the balancing figure
    const pass = () => SV.run(s, { skipValuation: true });
    h.currentTax = pass().V.npbt.slice(0, H).map(x => Math.round(Math.max(0, x) * 0.225));
    h.commonDiv = pass().V.npaui.slice(0, H).map(x => Math.round(Math.max(0, x) * 0.55));
    h.taxPayable = h.currentTax.map(x => Math.round(x * 0.5));
    h.cash = pass().V.check.slice(0, H).map(c => Math.round(-c));

    const A = s.assume, set = (k, method, v) => { A[k] = { method, values: Array.isArray(v) ? v : rep(v, P) }; };
    set('sales', 'growth', [14, 12, 10, 8, 7]);
    set('cogs', 'pctSales', 61); set('sga', 'pctSales', 20.5); set('depOpex', 'pctGrossPlant', 9);
    set('currentTax', 'taxRate', 22.5); set('commonDiv', 'payout', 55);
    set('cash', 'pctSales', 5); set('ar', 'daysSales', 40); set('inventory', 'daysCogs', 60); set('otherCA', 'flat', 0);
    set('ap', 'daysCogs', 35); set('taxPayable', 'pctTax', 50); set('accruedExp', 'pctSales', 1.2);

    s.fixedAssets.additions = { land: rep(0, P), building: rep(0, P), machinery: [380000, 90000, 100000, 100000, 110000], cip: rep(0, P) };
    s.debt.existing = [{ id: uid('d'), name: L('Bank loan', 'قرض بنكي'), rate: 20, cp0: 120000, lt0: 120000, cp: [120000, 0, 0, 0, 0] }];
    s.debt.newDebt = [{ id: uid('n'), name: L('Loan for a new cutting machine', 'قرض ماكينة تقطيع جديدة'), rate: 20, draw: [250000, 0, 0, 0, 0], cp: [0, 80000, 80000, 80000, 10000] }];
    return s;
  }

  function blank() {
    const s = baseState(3, 5, new Date().getFullYear() - 3);
    s.meta.company = L('New company', 'شركة جديدة');
    return s;
  }

  /**
   * Version 1 models used the bank-template chart of accounts (about 115 lines).
   * Fold every old line into the nearest company line so old files still open and still balance.
   */
  const FOLD = {
    depOpex: ['depCogs', 'depOpex'], provisions: ['provisions', 'goodwillImp'],
    interest: ['intExisting', 'intNew'], currentTax: ['currentTax', 'deferredTax'], commonDiv: ['commonDiv', 'prefDiv'],
    inventory: ['rm', 'wip', 'fg', 'otherInv'], otherCA: ['otherCA', 'dueFromSisterOp', 'accruedRev'],
    otherTangible: ['otherTangible', 'dueFromSisterLT', 'dta', 'prepaids'], otherIntang: ['otherIntang', 'goodwill'],
    debtCurrent: ['stdExisting', 'stdNew', 'cpSeniorExisting', 'cpSeniorNew', 'cpLease', 'cpTax', 'cpSubNew'],
    debtNonCurrent: ['ltLease', 'ltSeniorExisting', 'ltSeniorNew', 'ltSubNew', 'ltTax'],
    otherCL: ['otherCL', 'intPayable', 'divPayable', 'dueToSisterOp', 'dueToSisterLT'],
    otherNCL: ['otherNCL1', 'otherNCL2', 'otherNCL3', 'deferredTaxes', 'provisionTaxBal', 'provisionBal', 'minorityInt', 'otherGrey'],
    common: ['common', 'pref']
  };
  // signed lines: positive = income / credit
  const FOLD_SIGNED = {
    otherIncome: [['provisionCharge', 1], ['divIncome', 1], ['provisionTax', 1], ['fx', 1], ['sundry1', 1], ['sundry2', 1], ['unusual1', 1], ['unusual2', 1], ['minority', -1]],
    otherReserves: [['treasury', 1], ['legal', 1], ['general', 1], ['otherReserves', 1]]
  };
  function migrate(s) {
    const h = s.hist || {}, H = Math.max(1, Math.round(+s.meta.histYears) || 1), out = { reOpening0: +h.reOpening0 || 0 };
    const v = (k, i) => { const a = h[k]; const n = Array.isArray(a) ? parseFloat(a[i]) : NaN; return isFinite(n) ? n : 0; };
    const has = keys => keys.some(k => Array.isArray(h[k]));
    const sumRow = (keys, f) => { const r = []; for (let i = 0; i < H; i++) r.push(keys.reduce((t, k) => t + f(k, i), 0)); return r; };
    const handled = {};
    Object.keys(FOLD).forEach(nk => { FOLD[nk].forEach(k => { handled[k] = 1; }); if (has(FOLD[nk])) out[nk] = sumRow(FOLD[nk], (k, i) => Math.abs(v(k, i))); });
    Object.keys(FOLD_SIGNED).forEach(nk => { FOLD_SIGNED[nk].forEach(p => { handled[p[0]] = 1; }); if (has(FOLD_SIGNED[nk].map(p => p[0]))) out[nk] = sumRow(FOLD_SIGNED[nk], (p, i) => p[1] * (p[1] < 0 ? Math.abs(v(p[0], i)) : v(p[0], i))); });
    if (has(['ar', 'allowance'])) { out.ar = sumRow(['ar'], (k, i) => Math.abs(v('ar', i)) - Math.abs(v('allowance', i))); handled.ar = handled.allowance = 1; }
    Object.keys(h).forEach(k => { if (!handled[k] && !(k in out) && SV.BY[k] && SV.BY[k].kind !== 'calc') out[k] = h[k]; });
    // gain on disposals and memo lines carry over unchanged; drop anything the new chart has no place for
    s.hist = out;
    // forecast drivers: keep those whose line and method still exist; combine the obvious splits
    const A = s.assume || {}, NA = {};
    Object.keys(A).forEach(k => { const L = SV.BY[k]; if (L && L.methods && L.methods.indexOf(A[k].method) >= 0) NA[k] = A[k]; });
    const addUp = (nk, keys, method) => {
      const xs = keys.map(k => A[k]).filter(x => x && x.method === method);
      if (!xs.length) return;
      const n = Math.max.apply(null, xs.map(x => (x.values || []).length));
      const vals = []; for (let k = 0; k < n; k++) vals.push(xs.reduce((t, x) => t + (parseFloat(x.values && x.values[k]) || 0), 0));
      NA[nk] = { method, values: vals };
    };
    addUp('inventory', ['rm', 'wip', 'fg', 'otherInv'], 'daysCogs');
    addUp('depOpex', ['depCogs', 'depOpex'], 'pctGrossPlant');
    s.assume = NA;
    (s.debt && s.debt.existing || []).forEach(t => { delete t.kind; });
    s.version = 2;
    return s;
  }

  function normalise(s) {
    const d = baseState(3, 5, 2021);
    if (!s || typeof s !== 'object' || !s.meta) return demo();
    // the app is for micro and small companies: older "full" models open the same way, valued with one required return
    const wasFull = s.meta.mode !== 'simple';
    s.meta = Object.assign({}, d.meta, s.meta, { mode: 'simple' });
    if (s.meta.size === 'medium' || s.meta.size === 'large') s.meta.size = 'auto';
    if (!(s.version >= 2)) migrate(s);
    s.hist = s.hist || { reOpening0: 0 };
    s.assume = s.assume || {};
    s.segments = Array.isArray(s.segments) ? s.segments : [];
    s.fixedAssets = Object.assign({ additions: {}, disposals: {} }, s.fixedAssets);
    s.fixedAssets.disposals = Object.assign({ land: {}, building: {}, machinery: {}, other: {} }, s.fixedAssets.disposals);
    s.debt = Object.assign({ existing: [], leases: [], revolver: { rate: 0, balance: [] }, newDebt: [] }, s.debt);
    s.covenants = []; // bank limits on ratios are for larger companies
    s.customLines = Array.isArray(s.customLines) ? s.customLines.filter(c => c && c.id && c.place) : [];
    const sr = (s.valuation || {}).simpleRate;
    s.valuation = Object.assign({}, d.valuation, s.valuation);
    // show the required return as a number instead of leaving it to inputs the app no longer asks for
    if (wasFull || sr === undefined || sr === '' || sr === null) s.valuation.simpleRate = Math.round(SV.wacc(s.valuation).wacc * 10000) / 100;
    [].concat(s.segments, s.debt.existing, s.debt.leases, s.debt.newDebt, s.covenants).forEach(x => { if (x && !x.id) x.id = uid('r'); });
    return s;
  }

  const OLD_DEMO = ['Demo Industrial Co. (fictional)', 'شركة الصناعات التجريبية (بيانات وهمية)'];
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) {
        const s = JSON.parse(raw);
        // the first example was a large factory: replace a saved copy with the small workshop, keeping the old one aside
        if (s && s.meta && OLD_DEMO.indexOf(s.meta.company) >= 0) { localStorage.setItem(KEY + ':old-example', raw); const d = demo(); save(d); return d; }
        return normalise(s);
      } } catch (e) { /* storage unavailable */ }
    return demo();
  }
  function save(state) { try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; } }
  function download(filename, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
    a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  root.SVStore = { uid, demo, empty: baseState, blank, normalise, migrate, load, save, download };
})(typeof self !== 'undefined' ? self : this);
