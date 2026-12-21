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
      meta: { company: L('New company', 'شركة جديدة'), currency: 'LE', units: "000's", firstYear, histYears: H, projYears: P },
      hist: { reOpening0: 0 },
      assume: {},
      useSegments: false,
      segments: [],
      fixedAssets: { additions: {}, disposals: { land: {}, building: {}, machinery: {}, other: {} } },
      debt: { existing: [], leases: [], revolver: { rate: 0, balance: [] }, newDebt: [] },
      covenants: [],
      valuation: { rf: 21, beta: 1, erp: 6.5, crp: 0, sizePrem: 0, costDebt: 20, taxRate: 22.5, debtWeight: 30,
        terminal: 'gordon', growth: 8, exitMultiple: 6, midYear: true, addInvestments: true }
    };
  }

  /** Fictional mid-sized manufacturer. History is generated so each balance sheet balances (cash is the balancing item). */
  function demo() {
    const H = 5, P = 10, s = baseState(H, P, 2021);
    s.meta.company = L('Demo Industrial Co. (fictional)', 'شركة الصناعات التجريبية (بيانات وهمية)');
    const sales = [4200000, 4750000, 5300000, 6100000, 6800000];
    const pct = (a, p) => a.map((x, i) => Math.round(x * (Array.isArray(p) ? p[i] : p)));
    const cogs = pct(sales, [0.68, 0.67, 0.66, 0.66, 0.65]);
    const h = s.hist;
    Object.assign(h, {
      sales, cogs,
      depOpex: [210000, 222000, 240000, 258000, 280000],
      sga: pct(sales, 0.09), provisions: rep(20000, 5), otherAmort: [8000, 8000, 9000, 9000, 10000],
      interest: [120000, 110000, 100000, 95000, 85000], intIncome: [15000, 20000, 25000, 30000, 35000],
      otherIncome: [-25000, 10000, -55000, 0, -20000],
      stockPrice: [20, 22, 25, 30, 34], shares: rep(100000, 5),
      mktSec: [250000, 280000, 320000, 380000, 440000],
      ar: sales.map(x => Math.round(x * 59 / 365)), inventory: cogs.map(x => Math.round(x * 90 / 365)),
      advPay: pct(cogs, 0.03), otherCA: pct(sales, 0.015),
      land: rep(150000, 5), building: [900000, 930000, 960000, 1000000, 1050000], machinery: [3000000, 3250000, 3500000, 3800000, 4150000], cip: [200000, 150000, 250000, 180000, 220000],
      investments: rep(250000, 5), otherTangible: [45000, 47000, 49000, 51000, 53000], otherIntang: [80000, 80000, 90000, 90000, 100000],
      debtCurrent: [450000, 430000, 410000, 400000, 390000], debtNonCurrent: [1350000, 1200000, 1050000, 900000, 750000],
      ap: cogs.map(x => Math.round(x * 50 / 365)), accruedExp: cogs.map(x => Math.round(x * 20 / 365)), otherCL: rep(100000, 5),
      otherNCL: [270000, 305000, 340000, 375000, 410000],
      common: rep(1000000, 5), apic: rep(200000, 5)
    });
    // accumulated depreciation / amortisation build up from an opening balance
    let ad = 1500000, am = 30000;
    h.accumDep = h.depOpex.map(d => (ad += d));
    h.accumAmort = h.otherAmort.map(a => (am += a));
    h.reOpening0 = 800000;
    h.otherReserves = [100000, 130000, 165000, 205000, 250000];
    h.cash = rep(0, 5);
    // taxes from a first pass, then dividends & tax payable, then cash as the balancing figure
    const pass = () => SV.run(s, { skipValuation: true });
    let r = pass();
    h.currentTax = r.V.npbt.slice(0, H).map(x => Math.round(Math.max(0, x) * 0.225));
    r = pass();
    h.commonDiv = r.V.npaui.slice(0, H).map(x => Math.round(Math.max(0, x) * 0.35));
    h.taxPayable = h.currentTax.map(x => Math.round(x * 0.5));
    r = pass();
    h.cash = r.V.check.slice(0, H).map(c => Math.round(-c));
    // keep cash healthy: if a year comes out thin, fund it with more short-term borrowing
    h.cash.forEach((c, i) => { const floor = Math.round(sales[i] * 0.04); if (c < floor) { h.debtCurrent[i] += floor - c; h.cash[i] = floor; } });

    // ---- forecast drivers
    const A = s.assume, set = (k, method, v) => { A[k] = { method, values: Array.isArray(v) ? v : rep(v, P) }; };
    set('sales', 'growth', [12, 11, 10, 9, 8, 7, 6, 6, 5, 5]);
    set('cogs', 'pctSales', 65); set('depOpex', 'pctGrossPlant', 5.1);
    set('sga', 'pctSales', 9); set('provisions', 'pctSales', 0.3); set('rnd', 'pctSales', 0);
    set('otherAmort', 'pctOtherIntang', 10);
    set('intIncome', 'rateSecurities', 8); set('otherIncome', 'value', 0); set('otherAdj', 'value', 0);
    set('currentTax', 'taxRate', 22.5); set('commonDiv', 'payout', 50);
    set('stockPrice', 'flat', 0); set('shares', 'flat', 0);
    set('cash', 'pctSales', 5); set('mktSec', 'flat', 0); set('ar', 'daysSales', 59);
    set('inventory', 'daysCogs', 90); set('advPay', 'pctCogs', 3); set('otherCA', 'pctSales', 1.5);
    set('ap', 'daysCogs', 50); set('taxPayable', 'pctTax', 50); set('accruedExp', 'daysCogsSga', 18);

    // ---- capex programme and one disposal
    s.fixedAssets.additions = {
      land: rep(0, P), building: [60000, 60000, 70000, 70000, 80000, 80000, 90000, 90000, 100000, 100000],
      machinery: [450000, 700000, 500000, 450000, 450000, 500000, 500000, 550000, 550000, 600000], cip: [100000, 150000, 50000, 0, 0, 0, 0, 0, 0, 0]
    };
    s.fixedAssets.disposals.machinery = { proceeds: [0, 0, 20000, 0, 0, 0, 0, 0, 0, 0], gbv: [0, 0, 100000, 0, 0, 0, 0, 0, 0, 0], accDep: [0, 0, 90000, 0, 0, 0, 0, 0, 0, 0] };

    // ---- loans
    s.debt.existing = [{ id: uid('d'), name: L('Bank term loan', 'قرض بنكي لأجل'), rate: 18, cp0: 150000, lt0: 750000, cp: [150000, 150000, 150000, 150000, 150000, 0, 0, 0, 0, 0] }];
    s.debt.revolver = { rate: 19, balance: [240000, 240000, 200000, 150000, 100000, 0, 0, 0, 0, 0] };
    s.debt.newDebt = [{ id: uid('n'), name: L('Expansion capex loan', 'قرض توسعات رأسمالية'), rate: 17, draw: [0, 600000, 0, 0, 0, 0, 0, 0, 0, 0], cp: [0, 0, 0, 120000, 120000, 120000, 120000, 120000, 0, 0] }];

    s.covenants = [
      { id: uid('c'), metric: 'current', op: '>=', threshold: 1.2 },
      { id: uid('c'), metric: 'netDebtEbitda', op: '<=', threshold: 3 }
    ];
    return s;
  }

  function blank() {
    const s = baseState(5, 10, new Date().getFullYear() - 5);
    s.meta.company = L('New company', 'شركة جديدة');
    s.meta.mode = 'simple'; // new models start in Simple mode (small companies); Full mode is one click away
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
    const d = baseState(5, 10, 2021);
    if (!s || typeof s !== 'object' || !s.meta) return demo();
    s.meta = Object.assign({}, d.meta, s.meta);
    if (!(s.version >= 2)) migrate(s);
    s.hist = s.hist || { reOpening0: 0 };
    s.assume = s.assume || {};
    s.segments = Array.isArray(s.segments) ? s.segments : [];
    s.fixedAssets = Object.assign({ additions: {}, disposals: {} }, s.fixedAssets);
    s.fixedAssets.disposals = Object.assign({ land: {}, building: {}, machinery: {}, other: {} }, s.fixedAssets.disposals);
    s.debt = Object.assign({ existing: [], leases: [], revolver: { rate: 0, balance: [] }, newDebt: [] }, s.debt);
    s.covenants = Array.isArray(s.covenants) ? s.covenants.filter(c => c && SV.RATIO_INDEX[c.metric]) : [];
    s.customLines = Array.isArray(s.customLines) ? s.customLines.filter(c => c && c.id && c.place) : [];
    s.valuation = Object.assign({}, d.valuation, s.valuation);
    [].concat(s.segments, s.debt.existing, s.debt.leases, s.debt.newDebt, s.covenants).forEach(x => { if (x && !x.id) x.id = uid('r'); });
    return s;
  }

  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return normalise(JSON.parse(raw)); } catch (e) { /* storage unavailable */ }
    return demo();
  }
  function save(state) { try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; } }
  function download(filename, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
    a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  root.SVStore = { uid, demo, blank, normalise, migrate, load, save, download };
})(typeof self !== 'undefined' ? self : this);
