/* Demo company (fictional numbers), blank template, persistence and file helpers. */
(function (root) {
  'use strict';
  const KEY = 'spreads-valuation:v1';
  let seq = 0;
  const uid = p => (p || 'x') + Date.now().toString(36) + (seq++).toString(36);
  const rep = (v, n) => new Array(n).fill(v);

  function baseState(H, P, firstYear) {
    return {
      version: 1,
      meta: { company: 'New company', currency: 'LE', units: "000's", firstYear, histYears: H, projYears: P },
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
    s.meta.company = 'Demo Industrial Co. (fictional)';
    const sales = [4200000, 4750000, 5300000, 6100000, 6800000];
    const pct = (a, p) => a.map((x, i) => Math.round(x * (Array.isArray(p) ? p[i] : p)));
    const cogs = pct(sales, [0.68, 0.67, 0.66, 0.66, 0.65]);
    const h = s.hist;
    Object.assign(h, {
      sales, cogs,
      depCogs: [180000, 190000, 205000, 220000, 240000], depOpex: [30000, 32000, 35000, 38000, 40000],
      sga: pct(sales, 0.09), provisions: rep(20000, 5), otherAmort: [8000, 8000, 9000, 9000, 10000],
      intExisting: [120000, 110000, 100000, 95000, 85000], intIncome: [15000, 20000, 25000, 30000, 35000],
      divIncome: rep(5000, 5), fx: [-10000, 25000, -40000, 15000, -5000], deferredTax: rep(5000, 5), minority: rep(10000, 5),
      stockPrice: [20, 22, 25, 30, 34], shares: rep(100000, 5),
      mktSec: [250000, 280000, 320000, 380000, 440000],
      ar: sales.map(x => Math.round(x * 60 / 365)), rm: cogs.map(x => Math.round(x * 45 / 365)), wip: cogs.map(x => Math.round(x * 10 / 365)),
      fg: cogs.map(x => Math.round(x * 30 / 365)), otherInv: cogs.map(x => Math.round(x * 5 / 365)),
      advPay: pct(cogs, 0.03), otherCA: pct(sales, 0.015),
      land: rep(150000, 5), building: [900000, 930000, 960000, 1000000, 1050000], machinery: [3000000, 3250000, 3500000, 3800000, 4150000], cip: [200000, 150000, 250000, 180000, 220000],
      investments: rep(250000, 5), dta: rep(20000, 5), prepaids: [25000, 27000, 29000, 31000, 33000], otherIntang: [80000, 80000, 90000, 90000, 100000],
      stdExisting: [300000, 280000, 260000, 250000, 240000], cpSeniorExisting: rep(150000, 5), ltSeniorExisting: [1350000, 1200000, 1050000, 900000, 750000],
      ap: cogs.map(x => Math.round(x * 50 / 365)), accruedExp: cogs.map(x => Math.round(x * 20 / 365)), otherCL: rep(100000, 5),
      otherNCL1: rep(60000, 5), deferredTaxes: [40000, 45000, 50000, 55000, 60000], minorityInt: [70000, 80000, 90000, 100000, 110000],
      common: rep(1000000, 5), apic: rep(200000, 5)
    });
    h.allowance = h.ar.map(x => Math.round(x * 0.02));
    // accumulated depreciation / amortisation build up from an opening balance
    let ad = 1500000, am = 30000;
    h.accumDep = h.depCogs.map((d, i) => (ad += d + h.depOpex[i]));
    h.accumAmort = h.otherAmort.map(a => (am += a));
    h.provisionBal = [100000, 120000, 140000, 160000, 180000];
    h.provisionCharge = rep(-20000, 5);
    h.reOpening0 = 800000;
    h.legal = [100000, 130000, 165000, 205000, 250000];
    h.cash = rep(0, 5);
    // taxes from a first pass, then dividends & tax payable, then cash as the balancing figure
    const pass = () => SV.run(s, { skipValuation: true });
    let r = pass();
    h.currentTax = r.V.npbt.slice(0, H).map((x, i) => Math.round(Math.max(0, x - r.V.provisions[i]) * 0.225));
    r = pass();
    h.commonDiv = r.V.npaui.slice(0, H).map(x => Math.round(Math.max(0, x) * 0.35));
    h.taxPayable = h.currentTax.map(x => Math.round(x * 0.5));
    r = pass();
    h.cash = r.V.check.slice(0, H).map(c => Math.round(-c));
    // keep cash healthy: if a year comes out thin, fund it with more short-term debt
    h.cash.forEach((c, i) => { const floor = Math.round(sales[i] * 0.04); if (c < floor) { h.stdExisting[i] += floor - c; h.cash[i] = floor; } });

    // ---- projection drivers
    const A = s.assume, set = (k, method, v) => { A[k] = { method, values: Array.isArray(v) ? v : rep(v, P) }; };
    set('sales', 'growth', [12, 11, 10, 9, 8, 7, 6, 6, 5, 5]);
    set('cogs', 'pctSales', 65); set('depCogs', 'pctGrossPlant', 4.4); set('depOpex', 'pctGrossPlant', 0.75);
    set('sga', 'pctSales', 9); set('provisions', 'pctSales', 0.3); set('rnd', 'pctSales', 0); set('goodwillImp', 'pctGoodwill', 0);
    set('otherAmort', 'pctOtherIntang', 10);
    set('provisionCharge', 'value', -20000);
    set('intIncome', 'rateSecurities', 8); set('divIncome', 'flat', 0);
    ['provisionTax', 'fx', 'sundry1', 'sundry2', 'unusual1', 'unusual2', 'otherAdj'].forEach(k => set(k, 'value', 0));
    set('currentTax', 'taxRate', 22.5); set('deferredTax', 'value', 5000); set('minority', 'flat', 0);
    set('prefDiv', 'coupon', 0); set('commonDiv', 'payout', 50);
    set('stockPrice', 'flat', 0); set('shares', 'flat', 0);
    set('cash', 'pctSales', 5); set('mktSec', 'flat', 0); set('ar', 'daysSales', 60); set('allowance', 'pctAR', 2);
    set('rm', 'daysCogs', 45); set('wip', 'daysCogs', 10); set('fg', 'daysCogs', 30); set('otherInv', 'daysCogs', 5);
    set('advPay', 'pctCogs', 3); set('dueFromSisterOp', 'flat', 0); set('otherCA', 'pctSales', 1.5); set('accruedRev', 'flat', 0);
    set('ap', 'daysCogs', 50); set('taxPayable', 'pctTax', 50); set('accruedExp', 'daysCogsSga', 18); set('divPayable', 'flat', 0);

    // ---- fixed assets: capex programme and one disposal
    s.fixedAssets.additions = {
      land: rep(0, P), building: [60000, 60000, 70000, 70000, 80000, 80000, 90000, 90000, 100000, 100000],
      machinery: [450000, 700000, 500000, 450000, 450000, 500000, 500000, 550000, 550000, 600000], cip: [100000, 150000, 50000, 0, 0, 0, 0, 0, 0, 0]
    };
    s.fixedAssets.disposals.machinery = { proceeds: [0, 0, 20000, 0, 0, 0, 0, 0, 0, 0], gbv: [0, 0, 100000, 0, 0, 0, 0, 0, 0, 0], accDep: [0, 0, 90000, 0, 0, 0, 0, 0, 0, 0] };

    // ---- debt
    s.debt.existing = [{ id: uid('d'), name: 'Syndicated term loan', kind: 'senior', rate: 18, cp0: 150000, lt0: 750000, cp: [150000, 150000, 150000, 150000, 150000, 0, 0, 0, 0, 0] }];
    s.debt.revolver = { rate: 19, balance: [240000, 240000, 200000, 150000, 100000, 0, 0, 0, 0, 0] };
    s.debt.newDebt = [{ id: uid('n'), name: 'Expansion capex loan', sub: false, rate: 17, draw: [0, 600000, 0, 0, 0, 0, 0, 0, 0, 0], cp: [0, 0, 0, 120000, 120000, 120000, 120000, 120000, 0, 0] }];

    s.covenants = [
      { id: uid('c'), metric: 'current', op: '>=', threshold: 1.2 },
      { id: uid('c'), metric: 'debtEquity', op: '<=', threshold: 1.5 },
      { id: uid('c'), metric: 'icEbitda', op: '>=', threshold: 3 },
      { id: uid('c'), metric: 'netDebtEbitda', op: '<=', threshold: 3 }
    ];
    return s;
  }

  function blank() {
    const s = baseState(5, 10, new Date().getFullYear() - 5);
    s.meta.company = 'New company';
    return s;
  }

  function normalise(s) {
    const d = baseState(5, 10, 2021);
    if (!s || typeof s !== 'object' || !s.meta) return demo();
    s.meta = Object.assign({}, d.meta, s.meta);
    s.hist = s.hist || { reOpening0: 0 };
    s.assume = s.assume || {};
    s.segments = Array.isArray(s.segments) ? s.segments : [];
    s.fixedAssets = Object.assign({ additions: {}, disposals: {} }, s.fixedAssets);
    s.fixedAssets.disposals = Object.assign({ land: {}, building: {}, machinery: {}, other: {} }, s.fixedAssets.disposals);
    s.debt = Object.assign({ existing: [], leases: [], revolver: { rate: 0, balance: [] }, newDebt: [] }, s.debt);
    s.covenants = Array.isArray(s.covenants) ? s.covenants : [];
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

  root.SVStore = { uid, demo, blank, normalise, load, save, download };
})(typeof self !== 'undefined' ? self : this);
