/*
 * Spreads & Valuation — calculation engine (pure, no DOM).
 *
 * A company financial model for small finance teams and analysts:
 *   income statement, balance sheet and a standard (IFRS-style, indirect) cash flow statement,
 *   forecast drivers per line, products (volume × price), capex, loans/leases/revolver,
 *   about 20 KPIs, optional loan covenants, and a DCF valuation (FCFF + WACC).
 *
 * Sign convention (internal): revenue/assets/liabilities/equity positive; expenses, contra
 * accounts and dividends negative. Users type natural (positive) amounts for expense lines;
 * LINE.sign converts them.
 *
 * Years: index 0..H-1 are actual (historical inputs), H..H+P-1 are forecast.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SV = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MODEL_VERSION = 2;

  // ---------------------------------------------------------------- forecast methods
  const M = {
    growth: 'Growth %', value: 'Amount', flat: 'Hold last year', pctSales: '% of revenue', pctCogs: '% of cost of sales',
    daysSales: 'Days of revenue', daysCogs: 'Days of cost of sales', daysCogsSga: 'Days of costs (cost of sales + running costs)',
    pctGrossPlant: '% of buildings and equipment', pctOtherIntang: '% of intangible assets',
    taxRate: 'Tax rate % of profit before tax', payout: 'Payout % of net profit',
    rateSecurities: 'Yield % on short-term investments', pctTax: '% of income tax'
  };
  const PCT_METHODS = { growth: 1, pctSales: 1, pctCogs: 1, pctGrossPlant: 1, pctOtherIntang: 1, taxRate: 1, payout: 1, rateSecurities: 1, pctTax: 1 };

  // ---------------------------------------------------------------- line catalogue
  // kind: 'in' = input line (actual input + forecast method), 'calc' = formula,
  // 'sched' = actual input, forecast by a schedule (capex, loans)
  function L(key, label, st, sign, kind, methods, extra) {
    return Object.assign({ key, label, st, sign, kind, methods: methods || null, def: methods ? methods[0] : null }, extra || {});
  }
  const V = ['value', 'flat'], F = ['flat', 'value'];
  const LINES = [
    // ---- income statement
    L('sales', 'Revenue', 'is', 1, 'in', ['growth', 'value', 'flat']),
    L('cogs', 'Cost of sales', 'is', -1, 'in', ['pctSales', 'value']),
    L('grossProfit', 'Gross profit', 'is', 1, 'calc', null, { total: 1 }),
    L('sga', 'Running costs (salaries, rent, admin)', 'is', -1, 'in', ['pctSales', 'value']),
    L('rnd', 'Research & development', 'is', -1, 'in', ['pctSales', 'value']),
    L('provisions', 'Other operating expenses', 'is', -1, 'in', ['pctSales', 'value']),
    L('depOpex', 'Depreciation', 'is', -1, 'in', ['pctGrossPlant', 'value']),
    L('otherAmort', 'Amortisation', 'is', -1, 'in', ['pctOtherIntang', 'value']),
    L('ebit', 'Operating profit', 'is', 1, 'calc', null, { total: 1 }),
    L('intIncome', 'Finance income', 'is', 1, 'in', ['rateSecurities', 'value']),
    L('interest', 'Loan interest', 'is', -1, 'sched', null, { src: 'Loans' }),
    L('otherIncome', 'Other income / (expense)', 'is', 1, 'in', V, { signed: 1 }),
    L('gainSale', 'Gain / (loss) on asset sales', 'is', 1, 'sched', null, { signed: 1, src: 'Capex › disposals' }),
    L('npbt', 'Profit before tax', 'is', 1, 'calc', null, { total: 1 }),
    L('currentTax', 'Income tax', 'is', -1, 'in', ['taxRate', 'value']),
    L('npaui', 'Net profit', 'is', 1, 'calc', null, { grand: 1 }),
    L('commonDiv', 'Owner withdrawals (dividends)', 'is', -1, 'in', ['payout', 'value']),
    L('otherAdj', 'Other changes in retained earnings', 'is', 1, 'in', V, { signed: 1 }),
    L('chgRE', 'Profit kept in the business', 'is', 1, 'calc', null, { total: 1 }),
    L('stockPrice', 'Share price (year end)', 'memo', 1, 'in', ['flat', 'value', 'growth'], { raw: 1 }),
    L('shares', 'Shares outstanding', 'memo', 1, 'in', F, { raw: 1 }),

    // ---- assets
    L('cash', 'Cash in hand and bank', 'ca', 1, 'in', ['pctSales', 'value', 'flat']),
    L('mktSec', 'Short-term investments', 'ca', 1, 'in', F),
    L('excessSec', 'Extra cash built up', 'ca', 1, 'calc'),
    L('ar', 'Owed by customers (receivables)', 'ca', 1, 'in', ['daysSales', 'pctSales', 'value']),
    L('inventory', 'Stock (inventory)', 'ca', 1, 'in', ['daysCogs', 'pctSales', 'value']),
    L('advPay', 'Advances to suppliers', 'ca', 1, 'in', ['pctCogs', 'value', 'flat']),
    L('otherCA', 'Other current assets', 'ca', 1, 'in', ['pctSales', 'value', 'flat']),
    L('tca', 'Total current assets', 'ca', 1, 'calc', null, { total: 1 }),
    L('land', 'Land', 'fa', 1, 'sched', null, { src: 'Capex' }),
    L('building', 'Buildings & shop fit-out', 'fa', 1, 'sched', null, { src: 'Capex' }),
    L('machinery', 'Equipment, vehicles & furniture', 'fa', 1, 'sched', null, { src: 'Capex' }),
    L('cip', 'Other / work in progress', 'fa', 1, 'sched', null, { src: 'Capex' }),
    L('grossPlant', 'Fixed assets at cost', 'fa', 1, 'calc', null, { sub: 1 }),
    L('accumDep', 'Less: accumulated depreciation', 'fa', -1, 'sched', null, { src: 'Prior + depreciation − disposals' }),
    L('netPPE', 'Fixed assets, net', 'fa', 1, 'calc', null, { total: 1 }),
    L('investments', 'Long-term investments', 'nca', 1, 'in', F),
    L('otherTangible', 'Other non-current assets', 'nca', 1, 'in', F),
    L('otherIntang', 'Intangible assets (incl. goodwill)', 'nca', 1, 'in', F),
    L('accumAmort', 'Less: accumulated amortisation', 'nca', -1, 'sched', null, { src: 'Prior + amortisation' }),
    L('netIntang', 'Net intangible assets', 'nca', 1, 'calc', null, { sub: 1 }),
    L('totalAssets', 'TOTAL ASSETS', 'nca', 1, 'calc', null, { grand: 1 }),

    // ---- liabilities and equity
    L('debtCurrent', 'Loans due within a year', 'cl', 1, 'sched', null, { src: 'Loans' }),
    L('ap', 'Owed to suppliers (payables)', 'cl', 1, 'in', ['daysCogs', 'pctSales', 'value']),
    L('taxPayable', 'Income tax payable', 'cl', 1, 'in', ['pctTax', 'value', 'flat']),
    L('accruedExp', 'Unpaid bills (accrued expenses)', 'cl', 1, 'in', ['daysCogsSga', 'pctSales', 'value']),
    L('downPay', 'Customer advances', 'cl', 1, 'in', ['pctSales', 'value', 'flat']),
    L('otherCL', 'Other current liabilities', 'cl', 1, 'in', F),
    L('tcl', 'Total current liabilities', 'cl', 1, 'calc', null, { total: 1 }),
    L('debtNonCurrent', 'Loans due after a year', 'ncl', 1, 'sched', null, { src: 'Loans' }),
    L('otherNCL', 'Other non-current liabilities (provisions, deferred tax)', 'ncl', 1, 'in', F),
    L('fundingGap', 'Cash shortfall to finance', 'ncl', 1, 'calc'),
    L('totalLiab', 'TOTAL LIABILITIES', 'ncl', 1, 'calc', null, { total: 1 }),
    L('common', 'Owner’s capital', 'eq', 1, 'in', F),
    L('apic', 'Share premium', 'eq', 1, 'in', F),
    L('reOpening', 'Profits kept so far, start of year', 'eq', 1, 'calc', null, { firstInput: 1 }),
    L('reClosing', 'Profits kept so far, end of year', 'eq', 1, 'calc', null, { sub: 1 }),
    L('otherReserves', 'Reserves (legal, general, other)', 'eq', 1, 'in', F, { signed: 1 }),
    L('totalEquity', 'TOTAL EQUITY', 'eq', 1, 'calc', null, { total: 1 }),
    L('totalLE', 'TOTAL LIABILITIES & EQUITY', 'eq', 1, 'calc', null, { grand: 1 }),
    L('check', 'Balance check (assets − liabilities & equity)', 'eq', 1, 'calc', null, { check: 1 })
  ];
  // Every forecast line can also simply grow from last year: value = prior × (1 + rate).
  LINES.forEach(l => { if (l.kind === 'in' && l.methods && l.methods.indexOf('growth') < 0) l.methods = l.methods.concat('growth'); });
  const BY = {}; LINES.forEach(l => { BY[l.key] = l; });
  const SECTIONS = { is: 'Income statement', memo: 'Share data', ca: 'Current assets', fa: 'Fixed assets', nca: 'Other assets', cl: 'Current liabilities', ncl: 'Long-term liabilities', eq: 'Owner’s equity' };

  // ---------------------------------------------------------------- user-added line items
  // state.customLines = [{ id, name, place }]; each becomes an input line `c_<id>` placed after `after`
  // and summed into the matching total (and its change into the cash flow).
  const CUSTOM_PLACES = {
    // new lines default to "hold last year" so they never vanish from the forecast before a driver is set
    opex:  { st: 'is',  after: 'otherAmort',    sign: -1, methods: ['flat', 'pctSales', 'value', 'growth'], title: 'Operating cost' },
    other: { st: 'is',  after: 'otherIncome',   sign: 1, signed: 1, methods: ['flat', 'value', 'growth', 'pctSales'], title: 'Other income / (expense)' },
    ca:    { st: 'ca',  after: 'otherCA',       sign: 1, methods: ['flat', 'pctSales', 'value', 'growth'], title: 'Current asset' },
    nca:   { st: 'nca', after: 'otherTangible', sign: 1, methods: ['flat', 'value', 'growth', 'pctSales'], title: 'Non-current asset' },
    cl:    { st: 'cl',  after: 'otherCL',       sign: 1, methods: ['flat', 'pctSales', 'value', 'growth'], title: 'Current liability' },
    ncl:   { st: 'ncl', after: 'otherNCL',      sign: 1, methods: ['flat', 'value', 'growth', 'pctSales'], title: 'Non-current liability' },
    eq:    { st: 'eq',  after: 'otherReserves', sign: 1, signed: 1, methods: ['flat', 'value', 'growth'], title: 'Equity item' }
  };
  function customLines(state) {
    return ((state && state.customLines) || []).filter(c => c && c.id && CUSTOM_PLACES[c.place]).map(c => {
      const p = CUSTOM_PLACES[c.place];
      return Object.assign({ key: 'c_' + c.id, id: c.id, custom: c.place, label: c.name || 'New line item', st: p.st, sign: p.sign, kind: 'in', methods: p.methods.slice(), def: p.methods[0] }, p.signed ? { signed: 1 } : {});
    });
  }
  /** Catalogue for this model: the standard lines with the user's own lines inserted in place. */
  function linesFor(state) {
    const cl = customLines(state);
    if (!cl.length) return LINES;
    const out = [];
    LINES.forEach(l => { out.push(l); cl.forEach(c => { if (CUSTOM_PLACES[c.custom].after === l.key) out.push(c); }); });
    return out;
  }
  function byFor(state) { const m = Object.assign({}, BY); customLines(state).forEach(c => { m[c.key] = c; }); return m; }

  // ---------------------------------------------------------------- helpers
  const num = v => { const n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : 0; };
  const zeros = n => new Array(n).fill(0);
  const sumKeys = (V, keys, i) => keys.reduce((s, k) => s + V[k][i], 0);
  const div = (a, b) => (b === 0 || !isFinite(b) ? NaN : a / b);

  function dims(state) {
    const H = Math.max(1, Math.min(10, Math.round(num(state.meta.histYears)) || 1));
    const P = Math.max(1, Math.min(15, Math.round(num(state.meta.projYears)) || 1));
    const y0 = Math.round(num(state.meta.firstYear)) || 2020;
    const years = []; for (let i = 0; i < H + P; i++) years.push(y0 + i);
    return { H, P, N: H + P, years };
  }
  function arr(a, n) { const out = zeros(n); if (Array.isArray(a)) for (let i = 0; i < n; i++) out[i] = num(a[i]); return out; }

  // ---------------------------------------------------------------- schedules
  /** Capex: additions and disposals per asset class; gain = proceeds − (gross book value − accumulated depreciation). */
  function fixedAssets(state, P) {
    const fa = state.fixedAssets || {};
    const g = (o, f) => arr(o && o[f], P);
    const add = fa.additions || {}, d = fa.disposals || {};
    const r = {
      addLand: g(add, 'land'), addBuilding: g(add, 'building'), addMachinery: g(add, 'machinery'), addCip: g(add, 'cip'),
      landProceeds: g(d.land, 'proceeds'), landGbv: g(d.land, 'gbv'),
      bldProceeds: g(d.building, 'proceeds'), bldGbv: g(d.building, 'gbv'), bldAcc: g(d.building, 'accDep'),
      macProceeds: g(d.machinery, 'proceeds'), macGbv: g(d.machinery, 'gbv'), macAcc: g(d.machinery, 'accDep'),
      othProceeds: g(d.other, 'proceeds'), othGbv: g(d.other, 'gbv'), othAcc: g(d.other, 'accDep')
    };
    r.grossAdditions = r.addLand.map((_, k) => r.addLand[k] + r.addBuilding[k] + r.addMachinery[k] + r.addCip[k]);
    r.bvDisposed = r.addLand.map((_, k) => r.landGbv[k] + r.bldGbv[k] + r.macGbv[k] + r.othGbv[k]);
    r.netBookAdditions = r.grossAdditions.map((a, k) => a - r.bvDisposed[k]);
    r.proceeds = r.addLand.map((_, k) => r.landProceeds[k] + r.bldProceeds[k] + r.macProceeds[k] + r.othProceeds[k]);
    r.accDepDisposed = r.addLand.map((_, k) => r.bldAcc[k] + r.macAcc[k] + r.othAcc[k]);
    r.gain = r.addLand.map((_, k) => (r.landProceeds[k] - r.landGbv[k]) + (r.bldProceeds[k] - (r.bldGbv[k] - r.bldAcc[k])) +
      (r.macProceeds[k] - (r.macGbv[k] - r.macAcc[k])) + (r.othProceeds[k] - (r.othGbv[k] - r.othAcc[k])));
    r.netPlantExp = r.grossAdditions.map((a, k) => a - r.proceeds[k]);
    return r;
  }

  /** Rate for forecast year k: base rate plus a yearly step (percentage points per year). */
  const rateAt = (t, k) => (num(t.rate) + num(t.rateStep) * k) / 100;

  /**
   * Existing loans: LT_k = LT_{k-1} − CP_k; interest = (CP_k + LT_k + CP_{k-1}/2) × rate_k
   * (an estimate of the average balance). With `pik` the interest is added to the principal instead of paid.
   */
  function existingDebt(state, P) {
    const out = { cp: zeros(P), lt: zeros(P), interest: zeros(P), pik: zeros(P), tranches: [] };
    (state.debt.existing || []).forEach(t => {
      const cpIn = arr(t.cp, P);
      let ltPrev = num(t.lt0), cpPrev = num(t.cp0);
      const rows = { name: t.name, cp: zeros(P), lt: zeros(P), interest: zeros(P), repaid: zeros(P), rate: zeros(P), pik: zeros(P) };
      for (let k = 0; k < P; k++) {
        const r = rateAt(t, k);
        const cp = Math.min(Math.max(0, cpIn[k]), Math.max(0, ltPrev));
        let lt = ltPrev - cp;
        const interest = (cp + lt + cpPrev / 2) * r;
        if (t.pik) { lt += interest; rows.pik[k] = interest; }
        rows.cp[k] = cp; rows.lt[k] = lt; rows.repaid[k] = cpPrev; rows.rate[k] = r; rows.interest[k] = interest;
        ltPrev = lt; cpPrev = cp;
        out.cp[k] += cp; out.lt[k] += lt; out.interest[k] += interest; out.pik[k] += rows.pik[k];
      }
      out.tranches.push(rows);
    });
    return out;
  }

  /** Leases: interest = opening liability × rate; principal = payment − interest − service costs. */
  function leases(state, P) {
    const out = { cp: zeros(P), lt: zeros(P), interest: zeros(P), list: [] };
    (state.debt.leases || []).forEach(t => {
      const rate = num(t.rate) / 100, mlp = arr(t.payment, P), ex = arr(t.exec, P);
      const prin = zeros(P + 1), end = zeros(P + 1), int = zeros(P + 1);
      let begin = num(t.pv0);
      for (let k = 0; k <= P; k++) {
        const pay = k < P ? mlp[k] : mlp[P - 1], e = k < P ? ex[k] : ex[P - 1];
        int[k] = begin * rate;
        prin[k] = Math.min(begin, Math.max(0, pay - int[k] - e));
        end[k] = begin - prin[k];
        begin = end[k];
      }
      const rows = { name: t.name, interest: int.slice(0, P), principal: prin.slice(0, P), end: end.slice(0, P), cp: zeros(P), lt: zeros(P) };
      for (let k = 0; k < P; k++) {
        rows.cp[k] = prin[k + 1]; rows.lt[k] = end[k] - prin[k + 1];
        out.cp[k] += rows.cp[k]; out.lt[k] += rows.lt[k]; out.interest[k] += int[k];
      }
      out.list.push(rows);
    });
    return out;
  }

  /** New financing: revolver balance × rate, plus new loans with drawdowns, amortised like existing loans. */
  function newFinance(state, P) {
    const nf = state.debt;
    const out = { revolver: arr(nf.revolver && nf.revolver.balance, P), revolverRate: zeros(P), cp: zeros(P), lt: zeros(P), interest: zeros(P), pik: zeros(P), tranches: [] };
    for (let k = 0; k < P; k++) {
      out.revolverRate[k] = rateAt(nf.revolver || {}, k);
      out.interest[k] += out.revolver[k] * out.revolverRate[k];
    }
    (nf.newDebt || []).forEach(t => {
      const draw = arr(t.draw, P), cpIn = arr(t.cp, P);
      let ltPrev = 0, cpPrev = 0;
      const rows = { name: t.name, cp: zeros(P), lt: zeros(P), interest: zeros(P), rate: zeros(P), pik: zeros(P) };
      for (let k = 0; k < P; k++) {
        const r = rateAt(t, k);
        const avail = ltPrev + Math.max(0, draw[k]);
        const cp = Math.min(Math.max(0, cpIn[k]), avail);
        let lt = avail - cp;
        const interest = (cp + lt + (k ? cpPrev / 2 : 0)) * r;
        if (t.pik) { lt += interest; rows.pik[k] = interest; out.pik[k] += interest; }
        rows.cp[k] = cp; rows.lt[k] = lt; rows.rate[k] = r; rows.interest[k] = interest;
        ltPrev = lt; cpPrev = cp;
        out.cp[k] += cp; out.lt[k] += lt; out.interest[k] += interest;
      }
      out.tranches.push(rows);
    });
    return out;
  }

  /** Products: revenue = volume × price; cost of sales = % of product revenue. */
  function segments(state, P, H) {
    const segs = (state.segments || []).filter(s => s && s.enabled !== false);
    const out = { sales: zeros(P), cogs: zeros(P), any: false, list: [] };
    segs.forEach(s => {
      const hv = arr(s.histVolume, H), hp = arr(s.histPrice, H);
      let vol = hv[H - 1], price = hp[H - 1];
      const r = { name: s.name, volume: zeros(P), price: zeros(P), sales: zeros(P), cogs: zeros(P), histSales: hv.map((v, i) => v * hp[i]) };
      const vm = s.volume || {}, pm = s.price || {}, cg = arr(s.cogsPct, P);
      const vv = arr(vm.values, P), pv = arr(pm.values, P);
      for (let k = 0; k < P; k++) {
        vol = vm.method === 'value' ? vv[k] : vol * (1 + vv[k] / 100);
        price = pm.method === 'value' ? pv[k] : price * (1 + pv[k] / 100);
        r.volume[k] = vol; r.price[k] = price; r.sales[k] = vol * price; r.cogs[k] = r.sales[k] * cg[k] / 100;
        out.sales[k] += r.sales[k]; out.cogs[k] += r.cogs[k];
      }
      out.list.push(r);
    });
    out.any = !!state.useSegments && segs.length > 0;
    return out;
  }

  // ---------------------------------------------------------------- core run
  function run(state, opts) {
    opts = opts || {};
    const { H, P, N, years } = dims(state);
    const LL = linesFor(state), BX = byFor(state), CL = customLines(state);
    const cKeys = place => CL.filter(c => c.custom === place).map(c => c.key);
    const CK = { opex: cKeys('opex'), other: cKeys('other'), ca: cKeys('ca'), nca: cKeys('nca'), cl: cKeys('cl'), ncl: cKeys('ncl'), eq: cKeys('eq') };
    const S = {}; LL.forEach(l => { S[l.key] = zeros(N); });
    const hist = state.hist || {};
    // actual-year inputs (natural sign → internal sign)
    LL.forEach(l => {
      if (l.kind === 'calc') return;
      const h = arr(hist[l.key], H);
      for (let i = 0; i < H; i++) S[l.key][i] = l.signed || l.raw ? h[i] : l.sign * Math.abs(h[i]);
    });
    S.reOpening[0] = num(hist.reOpening0);

    const fa = fixedAssets(state, P), ed = existingDebt(state, P), ls = leases(state, P), nf = newFinance(state, P), sg = segments(state, P, H);
    const A = state.assume || {};
    const a = (key, k) => { const x = A[key] || {}; return { m: x.method || BX[key].def, v: num(x.values && x.values[k]) }; };

    function plTotals(i) {
      S.grossProfit[i] = S.sales[i] + S.cogs[i];
      S.ebit[i] = S.grossProfit[i] + sumKeys(S, ['sga', 'rnd', 'provisions', 'depOpex', 'otherAmort'].concat(CK.opex), i);
      S.npbt[i] = S.ebit[i] + sumKeys(S, ['intIncome', 'interest', 'otherIncome', 'gainSale'].concat(CK.other), i);
    }
    function afterTax(i) {
      S.npaui[i] = S.npbt[i] + S.currentTax[i];
      S.chgRE[i] = S.npaui[i] + S.commonDiv[i] + S.otherAdj[i];
    }
    function bsTotals(i, proj) {
      S.grossPlant[i] = sumKeys(S, ['land', 'building', 'machinery', 'cip'], i);
      S.netPPE[i] = S.grossPlant[i] + S.accumDep[i];
      S.netIntang[i] = S.otherIntang[i] + S.accumAmort[i];
      const caExPlug = sumKeys(S, ['cash', 'mktSec', 'ar', 'inventory', 'advPay', 'otherCA'].concat(CK.ca), i);
      const assetsExPlug = caExPlug + S.netPPE[i] + sumKeys(S, ['investments', 'otherTangible'].concat(CK.nca), i) + S.netIntang[i];
      S.tcl[i] = sumKeys(S, ['debtCurrent', 'ap', 'taxPayable', 'accruedExp', 'downPay', 'otherCL'].concat(CK.cl), i);
      const liabExPlug = S.tcl[i] + sumKeys(S, ['debtNonCurrent', 'otherNCL'].concat(CK.ncl), i);
      S.reClosing[i] = S.reOpening[i] + S.chgRE[i];
      S.totalEquity[i] = sumKeys(S, ['common', 'apic', 'reClosing', 'otherReserves'].concat(CK.eq), i);
      const leExPlug = liabExPlug + S.totalEquity[i];
      if (proj) {
        S.fundingGap[i] = Math.max(0, assetsExPlug - leExPlug);
        S.excessSec[i] = Math.max(0, leExPlug - assetsExPlug);
      }
      S.tca[i] = caExPlug + S.excessSec[i];
      S.totalAssets[i] = assetsExPlug + S.excessSec[i];
      S.totalLiab[i] = liabExPlug + S.fundingGap[i];
      S.totalLE[i] = S.totalLiab[i] + S.totalEquity[i];
      S.check[i] = S.totalAssets[i] - S.totalLE[i];
    }

    // actual years
    for (let i = 0; i < H; i++) {
      if (i > 0) S.reOpening[i] = S.reClosing[i - 1];
      plTotals(i); afterTax(i); bsTotals(i, false);
    }

    // interest on the balancing items (charged on the opening balance, so there is no circular calculation)
    const dv = state.debt || {}, isSet = x => x !== undefined && x !== '' && x !== null;
    const gap = { gapRate: zeros(P), surplusRate: zeros(P), interest: zeros(P), income: zeros(P) };
    // tax losses carried forward (used against future taxable profit when tax is a % of profit before tax)
    const tl = { opening: zeros(P), added: zeros(P), used: zeros(P), closing: zeros(P) };
    let lossPool = Math.max(0, num(state.meta && state.meta.taxLoss0));

    // forecast years
    for (let k = 0; k < P; k++) {
      const i = H + k, p = i - 1;
      const proj = (key, base) => projectLine(key, k, base);
      function projectLine(key, k2, base) {
        const { m, v } = a(key, k2), L0 = BX[key], prev = S[key][i - 1];
        switch (m) {
          case 'flat': return prev;
          case 'growth': return prev * (1 + v / 100);
          case 'value': return L0.signed || L0.raw ? v : L0.sign * Math.abs(v);
          default: return L0.sign * Math.abs(base(m)) * v / (m.indexOf('days') === 0 ? 365 : 100);
        }
      }
      const salesB = () => S.sales[i], cogsAbs = () => Math.abs(S.cogs[i]);
      // revenue and direct costs (products override when enabled)
      S.sales[i] = sg.any && sg.sales[k] > 0 ? sg.sales[k] : proj('sales');
      S.cogs[i] = sg.any && sg.cogs[k] > 0 ? -sg.cogs[k] : proj('cogs', salesB);
      // PP&E roll-forward and depreciation
      S.land[i] = S.land[p] + fa.addLand[k] - fa.landGbv[k];
      S.building[i] = S.building[p] + fa.addBuilding[k] - fa.bldGbv[k];
      S.machinery[i] = S.machinery[p] + fa.addMachinery[k] - fa.macGbv[k];
      S.cip[i] = S.cip[p] + fa.addCip[k] - fa.othGbv[k];
      // land and work in progress are not depreciated; accumulated depreciation cannot exceed the cost of what is depreciated
      S.depOpex[i] = proj('depOpex', () => S.building[p] + S.machinery[p] + fa.addBuilding[k] + fa.addMachinery[k] - fa.bldGbv[k] - fa.macGbv[k]);
      const depRoom = Math.max(0, S.building[i] + S.machinery[i] + S.accumDep[p] + fa.accDepDisposed[k]);
      if (-S.depOpex[i] > depRoom) S.depOpex[i] = -depRoom;
      S.sga[i] = proj('sga', salesB); S.rnd[i] = proj('rnd', salesB); S.provisions[i] = proj('provisions', salesB);
      S.otherIntang[i] = proj('otherIntang');
      S.otherAmort[i] = proj('otherAmort', () => S.otherIntang[i]);
      // financing
      const ii = a('intIncome', k);
      gap.gapRate[k] = (isSet(dv.gapRate) ? num(dv.gapRate) : num((state.valuation || {}).costDebt)) / 100;
      gap.surplusRate[k] = isSet(dv.surplusRate) ? num(dv.surplusRate) / 100 : ii.m === 'rateSecurities' ? ii.v / 100 : 0;
      gap.interest[k] = S.fundingGap[p] * gap.gapRate[k];
      gap.income[k] = S.excessSec[p] * gap.surplusRate[k];
      S.interest[i] = -(ed.interest[k] + ls.interest[k] + nf.interest[k] + gap.interest[k]);
      S.debtCurrent[i] = nf.revolver[k] + ed.cp[k] + ls.cp[k] + nf.cp[k];
      S.debtNonCurrent[i] = ed.lt[k] + ls.lt[k] + nf.lt[k];
      S.mktSec[i] = proj('mktSec');
      S.intIncome[i] = proj('intIncome', () => S.mktSec[i]) + gap.income[k];
      S.otherIncome[i] = proj('otherIncome');
      S.gainSale[i] = fa.gain[k];
      CK.opex.concat(CK.other).forEach(key => { S[key][i] = proj(key, salesB); });
      plTotals(i);
      const ct = a('currentTax', k);
      tl.opening[k] = lossPool;
      if (ct.m === 'taxRate') {
        if (S.npbt[i] > 0) { tl.used[k] = Math.min(lossPool, S.npbt[i]); lossPool -= tl.used[k]; }
        else tl.added[k] = -S.npbt[i];
        lossPool += tl.added[k];
        S.currentTax[i] = -ct.v / 100 * Math.max(0, S.npbt[i] - tl.used[k]);
      } else S.currentTax[i] = ct.m === 'growth' ? proj('currentTax') : -Math.abs(ct.v);
      tl.closing[k] = lossPool;
      S.npaui[i] = S.npbt[i] + S.currentTax[i];
      const cd = a('commonDiv', k);
      S.commonDiv[i] = cd.m === 'payout' ? (S.npaui[i] > 0 ? -cd.v / 100 * S.npaui[i] : 0) : cd.m === 'growth' ? proj('commonDiv') : -Math.abs(cd.v);
      S.otherAdj[i] = proj('otherAdj');
      afterTax(i);
      S.stockPrice[i] = proj('stockPrice'); S.shares[i] = proj('shares');
      // working capital and other balances
      S.cash[i] = proj('cash', salesB);
      S.ar[i] = proj('ar', salesB);
      S.inventory[i] = proj('inventory', m => (m === 'pctSales' ? S.sales[i] : cogsAbs()));
      S.advPay[i] = proj('advPay', cogsAbs);
      S.otherCA[i] = proj('otherCA', salesB);
      S.accumDep[i] = S.accumDep[p] + fa.accDepDisposed[k] + S.depOpex[i];
      S.investments[i] = proj('investments'); S.otherTangible[i] = proj('otherTangible');
      S.accumAmort[i] = S.accumAmort[p] + S.otherAmort[i];
      S.ap[i] = proj('ap', m => (m === 'pctSales' ? S.sales[i] : cogsAbs()));
      S.taxPayable[i] = proj('taxPayable', () => S.currentTax[i]);
      S.accruedExp[i] = proj('accruedExp', m => (m === 'pctSales' ? S.sales[i] : cogsAbs() + Math.abs(S.sga[i])));
      S.downPay[i] = proj('downPay', salesB);
      ['otherCL', 'otherNCL', 'common', 'apic', 'otherReserves'].forEach(key => { S[key][i] = proj(key); });
      S.reOpening[i] = S.reClosing[p];
      CK.ca.concat(CK.nca, CK.cl, CK.ncl, CK.eq).forEach(key => { S[key][i] = proj(key, salesB); }); // user-added balances
      bsTotals(i, true);
    }

    const pik = zeros(N); for (let k = 0; k < P; k++) pik[H + k] = ed.pik[k] + nf.pik[k];
    const cf = cashFlow(S, N, pik, CK);
    const ratios = computeRatios(S, cf, N);
    const res = { H, P, N, years, V: S, cf, ratios, schedules: { fa, ed, ls, nf, sg, gap, tl }, lines: LL, by: BX };
    res.covenants = covenants(state, res);
    if (!opts.skipValuation) res.dcf = dcf(state, res);
    return res;
  }

  // ---------------------------------------------------------------- cash flow statement (indirect method)
  // kind: 'sub' subtotal, 'total' section total, 'grand' net change, 'memo' memo line, 'check' reconciliation
  const CF_ROWS = [
    ['npaui', 'Net profit', '', 'op'],
    ['addDA', '+ Depreciation (not paid in cash)', '', 'op'],
    ['lessGain', '− Gain on asset sales', '', 'op'],
    ['addPik', '+ Interest added to loans (non-cash)', '', 'op'],
    ['chgAR', 'Change in money owed by customers', '', 'op'],
    ['chgInv', 'Change in stock', '', 'op'],
    ['chgAdv', 'Change in advances to suppliers', '', 'op'],
    ['chgOtherCA', 'Change in other current assets', '', 'op'],
    ['chgAP', 'Change in money owed to suppliers', '', 'op'],
    ['chgAccrued', 'Change in unpaid bills', '', 'op'],
    ['chgDownPay', 'Change in customer advances', '', 'op'],
    ['chgTaxPay', 'Change in tax still to pay', '', 'op'],
    ['chgOtherCL', 'Change in other current liabilities', '', 'op'],
    ['chgCustomCur', 'Change in your added current items', '', 'op'],
    ['chgWC', 'Change in working capital', 'sub', 'op'],
    ['cfo', 'Cash from operating activities', 'total', 'op'],
    ['capex', 'Equipment and buildings bought', '', 'inv'],
    ['chgIntang', 'Purchase of intangible assets', '', 'inv'],
    ['chgInvestments', '(Increase) / decrease in long-term investments', '', 'inv'],
    ['chgMktSec', '(Set aside) / used from extra cash', '', 'inv'],
    ['chgOtherNCA', '(Increase) / decrease in other non-current assets', '', 'inv'],
    ['chgCustomNCA', 'Change in your added non-current assets', '', 'inv'],
    ['cfi', 'Cash from investing activities', 'total', 'inv'],
    ['chgDebt', 'Borrowings raised / (repaid), net', '', 'fin'],
    ['chgGap', 'Cash shortfall to finance', '', 'fin'],
    ['equityIssued', 'Money put in by the owner', '', 'fin'],
    ['dividends', 'Owner withdrawals', '', 'fin'],
    ['chgOtherNCL', 'Change in other non-current liabilities', '', 'fin'],
    ['chgCustomNCL', 'Change in your added non-current liabilities', '', 'fin'],
    ['otherEquity', 'Other equity movements', '', 'fin'],
    ['cff', 'Cash from financing activities', 'total', 'fin'],
    ['netCashFlow', 'Net change in cash', 'grand', ''],
    ['chgCash', 'Change in balance-sheet cash', '', ''],
    ['reconcile', 'Reconciliation (should be 0)', 'check', ''],
    ['fcf', 'Cash left after running costs and equipment (free cash flow)', 'memo', '']
  ];

  function cashFlow(S, N, pik, CK) {
    pik = pik || zeros(N);
    CK = CK || { ca: [], nca: [], cl: [], ncl: [], eq: [] };
    const c = {}; CF_ROWS.forEach(r => { c[r[0]] = new Array(N).fill(NaN); });
    for (let i = 1; i < N; i++) {
      const p = i - 1, d = k => S[k][i] - S[k][p], sumD = keys => keys.reduce((s, k) => s + d(k), 0);
      c.npaui[i] = S.npaui[i];
      c.addDA[i] = -(S.depOpex[i] + S.otherAmort[i]);
      c.lessGain[i] = -S.gainSale[i];
      c.addPik[i] = pik[i];
      c.chgAR[i] = -d('ar'); c.chgInv[i] = -d('inventory'); c.chgAdv[i] = -d('advPay'); c.chgOtherCA[i] = -d('otherCA');
      c.chgAP[i] = d('ap'); c.chgAccrued[i] = d('accruedExp'); c.chgDownPay[i] = d('downPay'); c.chgTaxPay[i] = d('taxPayable'); c.chgOtherCL[i] = d('otherCL');
      c.chgCustomCur[i] = -sumD(CK.ca) + sumD(CK.cl);
      c.chgWC[i] = ['chgAR', 'chgInv', 'chgAdv', 'chgOtherCA', 'chgAP', 'chgAccrued', 'chgDownPay', 'chgTaxPay', 'chgOtherCL', 'chgCustomCur'].reduce((s, k) => s + c[k][i], 0);
      c.cfo[i] = c.npaui[i] + c.addDA[i] + c.lessGain[i] + c.addPik[i] + c.chgWC[i];
      c.capex[i] = -(d('netPPE') - S.depOpex[i]) + S.gainSale[i];       // −additions + disposal proceeds
      c.chgIntang[i] = -(d('netIntang') - S.otherAmort[i]);
      c.chgInvestments[i] = -d('investments');
      c.chgMktSec[i] = -(d('mktSec') + d('excessSec'));
      c.chgOtherNCA[i] = -d('otherTangible');
      c.chgCustomNCA[i] = -sumD(CK.nca);
      c.cfi[i] = ['capex', 'chgIntang', 'chgInvestments', 'chgMktSec', 'chgOtherNCA', 'chgCustomNCA'].reduce((s, k) => s + c[k][i], 0);
      c.chgDebt[i] = d('debtCurrent') + d('debtNonCurrent') - pik[i];
      c.chgGap[i] = d('fundingGap');
      c.equityIssued[i] = d('common') + d('apic');
      c.dividends[i] = S.commonDiv[i];
      c.chgOtherNCL[i] = d('otherNCL');
      c.chgCustomNCL[i] = sumD(CK.ncl);
      c.otherEquity[i] = d('otherReserves') + S.otherAdj[i] + sumD(CK.eq);
      c.cff[i] = ['chgDebt', 'chgGap', 'equityIssued', 'dividends', 'chgOtherNCL', 'chgCustomNCL', 'otherEquity'].reduce((s, k) => s + c[k][i], 0);
      c.netCashFlow[i] = c.cfo[i] + c.cfi[i] + c.cff[i];
      c.chgCash[i] = d('cash');
      c.reconcile[i] = c.netCashFlow[i] - c.chgCash[i];
      c.fcf[i] = c.cfo[i] + c.capex[i] + c.chgIntang[i];
    }
    return c;
  }

  // ---------------------------------------------------------------- KPIs
  // fmt: pct | x | days | num | num2
  const RATIO_GROUPS = [
    ['Growth', [
      ['salesGrowth', 'Revenue growth', 'pct'], ['ebitdaGrowth', 'EBITDA growth', 'pct'], ['niGrowth', 'Net profit growth', 'pct']]],
    ['Profitability', [
      ['gpm', 'Gross margin', 'pct'], ['ebitdaPct', 'EBITDA margin', 'pct'], ['opm', 'Operating margin', 'pct'], ['npatPct', 'Net margin', 'pct']]],
    ['How fast cash moves', [
      ['arDays', 'Days customers take to pay', 'days'], ['invDays', 'Days stock is held', 'days'], ['apDays', 'Days you take to pay suppliers', 'days'],
      ['ccc', 'Days your cash is tied up', 'days'], ['assetUtil', 'Asset turnover', 'x']]],
    ['Paying the bills', [
      ['current', 'Cover for bills due within a year', 'x'], ['quick', 'Quick ratio', 'x'], ['nwc', 'Net working capital', 'num']]],
    ['Loans', [
      ['debtEquity', 'Loans for each 1 of your own money', 'x'], ['netDebtEbitda', 'Net debt / EBITDA', 'x'], ['icEbitda', 'Times cash profit covers loan interest', 'x']]],
    ['Returns', [
      ['roe', 'Profit on your own money', 'pct'], ['roa', 'Return on assets', 'pct'], ['roce', 'Return on capital employed', 'pct'], ['eps', 'Earnings per share', 'num2']]]
  ];
  const RATIO_INDEX = {}; RATIO_GROUPS.forEach(g => g[1].forEach(r => { RATIO_INDEX[r[0]] = { label: r[1], fmt: r[2], group: g[0] }; }));

  // The KPIs shown: earnings per share, EBITDA multiples and similar measures matter for larger companies, not for micro and small ones.
  const KPI_SKIP = { ebitdaGrowth: 1, ebitdaPct: 1, assetUtil: 1, quick: 1, nwc: 1, netDebtEbitda: 1, roa: 1, roce: 1, eps: 1 };
  const KPI_GROUPS = RATIO_GROUPS.map(g => [g[0], g[1].filter(r => !KPI_SKIP[r[0]])]);

  /** Borrowings counted as debt: loans, leases, revolver, and any financing still needed. */
  function fundedDebt(S, i) { return S.debtCurrent[i] + S.debtNonCurrent[i] + S.fundingGap[i]; }
  function ebitdaAt(S, i) { return S.ebit[i] - S.depOpex[i] - S.otherAmort[i]; }

  /** Growth vs the prior year; not meaningful (NaN) when the prior year is zero or negative (e.g. a loss turning into a profit). */
  function growth(cur, prev) { return prev > 0 ? cur / prev - 1 : NaN; }

  function computeRatios(S, c, N) {
    const R = {}; Object.keys(RATIO_INDEX).forEach(k => { R[k] = new Array(N).fill(NaN); });
    for (let i = 0; i < N; i++) {
      const g = k => S[k][i], s = g('sales'), cg = -g('cogs'), has = i > 0;
      const ebitda = ebitdaAt(S, i), fd = fundedDebt(S, i);
      if (has) {
        R.salesGrowth[i] = growth(s, S.sales[i - 1]);
        R.ebitdaGrowth[i] = growth(ebitda, ebitdaAt(S, i - 1));
        R.niGrowth[i] = growth(g('npaui'), S.npaui[i - 1]);
      }
      R.gpm[i] = div(g('grossProfit'), s); R.ebitdaPct[i] = div(ebitda, s); R.opm[i] = div(g('ebit'), s); R.npatPct[i] = div(g('npaui'), s);
      R.arDays[i] = div(g('ar'), s) * 365; R.invDays[i] = div(g('inventory'), cg) * 365; R.apDays[i] = div(g('ap'), cg) * 365;
      R.ccc[i] = R.arDays[i] + R.invDays[i] - R.apDays[i];
      R.assetUtil[i] = div(s, g('totalAssets'));
      R.current[i] = div(g('tca'), g('tcl'));
      R.quick[i] = div(g('cash') + g('mktSec') + g('excessSec') + g('ar'), g('tcl'));
      R.nwc[i] = g('tca') - g('tcl');
      R.debtEquity[i] = div(fd, g('totalEquity'));
      R.netDebtEbitda[i] = div(fd - g('cash') - g('mktSec') - g('excessSec'), ebitda);
      R.icEbitda[i] = div(ebitda, -g('interest'));
      R.roe[i] = div(g('npaui'), g('totalEquity')); R.roa[i] = div(g('npaui'), g('totalAssets'));
      R.roce[i] = div(g('ebit'), g('totalEquity') + fd);
      R.eps[i] = div(g('npaui'), g('shares'));
    }
    return R;
  }

  /** Optional loan covenants: a KPI with a minimum (>=) or maximum (<=), tested every year. */
  function covenants(state, res) {
    return (state.covenants || []).filter(cv => RATIO_INDEX[cv.metric]).map(cv => {
      const series = res.ratios[cv.metric];
      const meta = RATIO_INDEX[cv.metric];
      const thr = num(cv.threshold) / (meta.fmt === 'pct' ? 100 : 1);
      const results = series.map(v => (!isFinite(v) ? null : cv.op === '<=' ? v <= thr : v >= thr));
      return { metric: cv.metric, label: meta.label, op: cv.op, threshold: thr, fmt: meta.fmt, values: series, results };
    });
  }

  // ---------------------------------------------------------------- DCF valuation
  function wacc(v) {
    const ke = (num(v.rf) + num(v.beta) * num(v.erp) + num(v.crp) + num(v.sizePrem)) / 100;
    const kd = num(v.costDebt) / 100, t = num(v.taxRate) / 100, wd = Math.min(Math.max(num(v.debtWeight) / 100, 0), 1);
    return { ke, kdAfterTax: kd * (1 - t), wd, we: 1 - wd, wacc: (1 - wd) * ke + wd * kd * (1 - t) };
  }

  function dcf(state, res, override) {
    const v = Object.assign({}, state.valuation || {}, override || {});
    const { H, P, V: S, cf } = res;
    const w = wacc(v);
    // Micro and small companies: one required return replaces the WACC build-up, and value is for the whole business, not per share
    const simple = !!(state.meta && state.meta.mode === 'simple');
    const set = x => x !== undefined && x !== '' && x !== null;
    const r = set(v.waccOverride) ? num(v.waccOverride) / 100 : simple && set(v.simpleRate) ? num(v.simpleRate) / 100 : w.wacc;
    const t = num(v.taxRate) / 100, g = num(v.growth) / 100, mid = !!v.midYear;
    const rows = { year: [], ebit: [], taxOnEbit: [], nopat: [], da: [], capex: [], chgWC: [], fcff: [], factor: [], pv: [], ebitda: [] };
    let pool = Math.max(0, num(state.meta && state.meta.taxLoss0)), fullTaxN = 0;
    for (let k = 0; k < P; k++) {
      const i = H + k;
      const ebit = S.ebit[i], da = -(S.depOpex[i] + S.otherAmort[i]);
      const capex = cf.capex[i] + cf.chgIntang[i];
      const chgWC = cf.chgWC[i];
      // operating tax, after using tax losses carried forward
      const used = ebit > 0 ? Math.min(pool, ebit) : 0;
      pool += ebit > 0 ? -used : -ebit;
      const tax = ebit > 0 ? -(ebit - used) * t : 0;
      fullTaxN = ebit > 0 ? -ebit * t : 0;
      const fcff = ebit + tax + da + capex + chgWC;
      const n = k + 1 - (mid ? 0.5 : 0), factor = 1 / Math.pow(1 + r, n);
      rows.year.push(res.years[i]); rows.ebit.push(ebit); rows.taxOnEbit.push(tax); rows.nopat.push(ebit + tax); rows.da.push(da);
      rows.capex.push(capex); rows.chgWC.push(chgWC); rows.fcff.push(fcff); rows.factor.push(factor); rows.pv.push(fcff * factor); rows.ebitda.push(ebit + da);
    }
    // the terminal value assumes a normal tax charge (tax losses run out eventually)
    const last = P - 1, fcffN = rows.fcff[last] - rows.taxOnEbit[last] + fullTaxN, ebitdaN = rows.ebitda[last];
    let tv, impliedMultiple, impliedGrowth;
    if (v.terminal === 'exit') {
      tv = ebitdaN * num(v.exitMultiple);
      impliedGrowth = (tv * r - fcffN) / (tv + fcffN);
    } else {
      tv = r > g ? fcffN * (1 + g) / (r - g) : NaN;
      impliedMultiple = div(tv, ebitdaN);
    }
    // Gordon value continues the mid-year cash flows, so it is discounted like them; an exit multiple is a sale at the end of the last year
    const tvPeriods = P - (mid && v.terminal !== 'exit' ? 0.5 : 0);
    const pvTV = tv / Math.pow(1 + r, tvPeriods);
    const sumPV = rows.pv.reduce((x, y) => x + y, 0);
    const ev = sumPV + pvTV;
    // bridge at the valuation date (end of the last actual year)
    const b = H - 1;
    const debt = fundedDebt(S, b);
    const cash = S.cash[b] + S.mktSec[b] + S.excessSec[b];
    const invest = v.addInvestments ? S.investments[b] : 0;
    const equity = ev - debt + cash + invest;
    const shares = S.shares[b], price = S.stockPrice[b];
    const perShare = simple ? NaN : div(equity, shares);
    return {
      wacc: r, waccBuild: w, g, terminal: v.terminal === 'exit' ? 'exit' : 'gordon', exitMultiple: num(v.exitMultiple), midYear: mid,
      rows, tv, pvTV, tvPeriods, sumPV, ev, tvShare: div(pvTV, ev), impliedMultiple, impliedGrowth,
      bridge: { debt, cash, minority: 0, pref: 0, invest, equity }, shares, price, perShare, upside: div(perShare, price) - 1,
      valuationYear: res.years[b], simple
    };
  }

  /** Equity value per share across WACC × (growth or exit multiple) shifts. */
  function dcfSensitivity(state, res, waccSteps, termSteps) {
    const base = dcf(state, res);
    const exit = base.terminal === 'exit';
    return {
      wacc: waccSteps.map(d => base.wacc + d / 100),
      term: termSteps.map(d => (exit ? base.exitMultiple + d : base.g + d / 100)),
      exit, metric: base.simple ? 'equity' : 'perShare',
      grid: waccSteps.map(dw => termSteps.map(dt => {
        const o = { waccOverride: (base.wacc * 100 + dw) };
        if (exit) o.exitMultiple = base.exitMultiple + dt; else o.growth = base.g * 100 + dt;
        const x = dcf(state, res, o);
        return base.simple ? x.bridge.equity : x.perShare;
      }))
    };
  }

  // ---------------------------------------------------------------- historical averages (assumption hints)
  function histAverage(res, key, method) {
    const { H, V: S } = res, x = S[key];
    const vals = [];
    const push = (n, den, mult) => { if (den && isFinite(den) && den !== 0) vals.push(Math.abs(n) / Math.abs(den) * mult); };
    if (method === 'growth') {
      // CAGR of the magnitude (expenses are stored negative); needs the same sign at both ends
      let f = -1; for (let i = 0; i < H; i++) if (x[i] !== 0) { f = i; break; }
      if (f >= 0 && H - 1 > f && x[H - 1] !== 0 && Math.sign(x[f]) === Math.sign(x[H - 1])) return (Math.pow(x[H - 1] / x[f], 1 / (H - 1 - f)) - 1) * 100;
      return NaN;
    }
    const L0 = (res.by || BY)[key] || {};
    if (method === 'value' || method === 'flat') return L0.signed || L0.raw ? x[H - 1] : Math.abs(x[H - 1]);
    for (let i = 0; i < H; i++) {
      const g = k => S[k][i];
      switch (method) {
        case 'pctSales': push(x[i], g('sales'), 100); break;
        case 'pctCogs': push(x[i], g('cogs'), 100); break;
        case 'daysSales': push(x[i], g('sales'), 365); break;
        case 'daysCogs': push(x[i], g('cogs'), 365); break;
        case 'daysCogsSga': push(x[i], Math.abs(g('cogs')) + Math.abs(g('sga')), 365); break;
        case 'pctGrossPlant': push(x[i], g('building') + g('machinery'), 100); break;
        case 'pctOtherIntang': push(x[i], g('otherIntang'), 100); break;
        case 'taxRate': if (g('npbt') > 0) push(x[i], g('npbt'), 100); break;
        case 'payout': if (g('npaui') > 0) push(x[i], g('npaui'), 100); break;
        case 'rateSecurities': push(x[i], g('mktSec'), 100); break;
        case 'pctTax': push(x[i], g('currentTax'), 100); break;
      }
    }
    return vals.length ? vals.reduce((p, q) => p + q, 0) / vals.length : NaN;
  }

  return {
    MODEL_VERSION, LINES, BY, SECTIONS, METHODS: M, PCT_METHODS, CF_ROWS, RATIO_GROUPS, KPI_GROUPS, RATIO_INDEX,
    dims, run, dcf, dcfSensitivity, wacc, histAverage, fundedDebt, CUSTOM_PLACES, customLines, linesFor, byFor
  };
});
