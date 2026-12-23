/* Test data: a larger, listed manufacturer that uses every part of the engine (fictional numbers).
   The app itself is for micro and small companies; this keeps older, fuller model files covered by the tests. */
(function (root) {
  'use strict';
  const uid = SVStore.uid, L = en => en, rep = (v, n) => new Array(n).fill(v);
  function baseState(H, P, firstYear) {
    const s = SVStore.empty(H, P, firstYear);
    s.meta.units = "000's"; delete s.meta.mode;
    return s;
  }
  /** Fictional mid-sized manufacturer. History is generated so each balance sheet balances (cash is the balancing item). */
  function fullModel() {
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

  root.fullModel = fullModel;
})(window);
