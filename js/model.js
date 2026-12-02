/*
 * Spreads & Valuation — calculation engine (pure, no DOM).
 *
 * Rebuilds the logic of a bank-style financial spreading template:
 *   Spreads (income statement, balance sheet, cash flow, fact sheet, covenants),
 *   Inc Stat Proj (segment volume × price), Fixed Assets Proj, LTD Runoff, New Finance
 * and adds a DCF valuation (FCFF + WACC).
 *
 * Sign convention (internal): revenue/assets/liabilities/equity positive; expenses, contra
 * accounts and dividends negative — the same as the template. Users type natural (positive)
 * amounts for expense lines; LINE.sign converts them.
 *
 * Years: index 0..H-1 are historical (spread inputs), H..H+P-1 are projections.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SV = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- line catalogue
  // kind: 'in' = input line (historical input + projection method), 'calc' = formula, 'sched' = from a schedule
  // (historical input, projected by a schedule), 'hist' = historical input only (0 in projections)
  const M = {
    growth: 'Growth %', value: 'Amount', flat: 'Hold last year', pctSales: '% of sales', pctCogs: '% of COGS',
    daysSales: 'Days of sales', daysCogs: 'Days of COGS', daysCogsSga: 'Days of COGS+SG&A',
    pctGrossPlant: '% of gross plant', pctGoodwill: '% of goodwill', pctOtherIntang: '% of other intangibles',
    pctAR: '% of receivables', taxRate: 'Tax rate %', payout: 'Payout % of NPAUI', coupon: 'Coupon % of pref. stock',
    rateSecurities: 'Yield % on securities', pctTax: '% of tax expense', pctDiv: '% of common dividends'
  };
  const PCT_METHODS = { growth: 1, pctSales: 1, pctCogs: 1, pctGrossPlant: 1, pctGoodwill: 1, pctOtherIntang: 1, pctAR: 1, taxRate: 1, payout: 1, coupon: 1, rateSecurities: 1, pctTax: 1, pctDiv: 1 };

  function L(key, label, st, sign, kind, methods, extra) {
    return Object.assign({ key, label, st, sign, kind, methods: methods || null, def: methods ? methods[0] : null }, extra || {});
  }
  const V = ['value', 'flat'], F = ['flat', 'value'];
  const LINES = [
    // ---- income statement
    L('sales', 'Net sales', 'is', 1, 'in', ['growth', 'value', 'flat']),
    L('cogs', 'Cost of goods sold', 'is', -1, 'in', ['pctSales', 'value']),
    L('depCogs', 'Depreciation (in COGS)', 'is', -1, 'in', ['pctGrossPlant', 'value']),
    L('grossProfit', 'Gross profit', 'is', 1, 'calc', null, { total: 1 }),
    L('depOpex', 'Depreciation', 'is', -1, 'in', ['pctGrossPlant', 'value']),
    L('sga', 'SG&A expense', 'is', -1, 'in', ['pctSales', 'value']),
    L('provisions', 'Provisions', 'is', -1, 'in', ['pctSales', 'value']),
    L('rnd', 'R&D', 'is', -1, 'in', ['pctSales', 'value']),
    L('goodwillImp', 'Goodwill impairment', 'is', -1, 'in', ['pctGoodwill', 'value']),
    L('otherAmort', 'Other amortization', 'is', -1, 'in', ['pctOtherIntang', 'value']),
    L('ebit', 'Net operating profit (EBIT)', 'is', 1, 'calc', null, { total: 1 }),
    L('intExisting', 'Interest expense — existing debt', 'is', -1, 'sched', null, { src: 'Debt › existing tranches & leases' }),
    L('intNew', 'Interest expense — new debt', 'is', -1, 'sched', null, { src: 'Debt › new financing' }),
    L('provisionCharge', 'Provision (charge) / release', 'is', 1, 'in', V, { signed: 1 }),
    L('intIncome', 'Interest income', 'is', 1, 'in', ['rateSecurities', 'value']),
    L('divIncome', 'Dividend income', 'is', 1, 'in', F),
    L('provisionTax', 'Provision for tax', 'is', 1, 'in', V, { signed: 1 }),
    L('fx', 'FX gain / (loss)', 'is', 1, 'in', V, { signed: 1 }),
    L('sundry1', 'Sundry income / (expense)', 'is', 1, 'in', V, { signed: 1 }),
    L('sundry2', 'Sundry income / (expense) 2', 'is', 1, 'in', V, { signed: 1 }),
    L('npbt', 'Net profit before tax', 'is', 1, 'calc', null, { total: 1 }),
    L('currentTax', 'Current tax expense', 'is', -1, 'in', ['taxRate', 'value']),
    L('deferredTax', 'Deferred tax expense', 'is', -1, 'in', ['value', 'taxRate']),
    L('totalTax', 'Total tax expense', 'is', 1, 'calc', null, { sub: 1 }),
    L('npat', 'Net profit after tax', 'is', 1, 'calc', null, { total: 1 }),
    L('minority', 'Minority interest expense', 'is', -1, 'in', F),
    L('gainSale', 'Gain / (loss) on sale of plant', 'is', 1, 'sched', null, { signed: 1, src: 'Fixed assets › dispositions' }),
    L('unusual1', 'Other unusual item', 'is', 1, 'in', V, { signed: 1 }),
    L('unusual2', 'Other unusual item 2', 'is', 1, 'in', V, { signed: 1 }),
    L('npaui', 'Net profit after unusual items (NPAUI)', 'is', 1, 'calc', null, { total: 1 }),
    L('prefDiv', 'Preferred dividends', 'is', -1, 'in', ['coupon', 'value']),
    L('commonDiv', 'Common dividends', 'is', -1, 'in', ['payout', 'value']),
    L('otherAdj', 'Other adjustment to R/E', 'is', 1, 'in', V, { signed: 1 }),
    L('chgRE', 'Total change in retained earnings', 'is', 1, 'calc', null, { total: 1 }),
    L('stockPrice', 'Share price (year end)', 'memo', 1, 'in', ['flat', 'value', 'growth'], { raw: 1 }),
    L('shares', 'Common shares outstanding', 'memo', 1, 'in', F, { raw: 1 }),

    // ---- assets
    L('cash', 'Cash', 'ca', 1, 'in', ['pctSales', 'value', 'flat']),
    L('mktSec', 'Marketable securities', 'ca', 1, 'in', F),
    L('excessSec', 'Marketable securities — excess (plug)', 'ca', 1, 'calc'),
    L('ar', 'Accounts receivable', 'ca', 1, 'in', ['daysSales', 'pctSales', 'value']),
    L('allowance', 'Less: allowances', 'ca', -1, 'in', ['pctAR', 'value']),
    L('netAR', 'Net receivables', 'ca', 1, 'calc', null, { sub: 1 }),
    L('rm', 'Raw materials', 'ca', 1, 'in', ['daysCogs', 'pctSales', 'value']),
    L('wip', 'Work in progress', 'ca', 1, 'in', ['daysCogs', 'pctSales', 'value']),
    L('fg', 'Finished goods', 'ca', 1, 'in', ['daysCogs', 'pctSales', 'value']),
    L('otherInv', 'Other inventory', 'ca', 1, 'in', ['daysCogs', 'pctSales', 'value']),
    L('totalInv', 'Total inventory', 'ca', 1, 'calc', null, { sub: 1 }),
    L('advPay', 'Advance payments', 'ca', 1, 'in', ['pctCogs', 'value', 'flat']),
    L('dueFromSisterOp', 'Due from sister co. (operational)', 'ca', 1, 'in', ['daysSales', 'value', 'flat']),
    L('otherCA', 'Other current assets', 'ca', 1, 'in', ['pctSales', 'value', 'flat']),
    L('accruedRev', 'Accrued revenue', 'ca', 1, 'in', ['pctSales', 'value', 'flat']),
    L('tca', 'Total current assets', 'ca', 1, 'calc', null, { total: 1 }),
    L('land', 'Land', 'fa', 1, 'sched', null, { src: 'Fixed assets' }),
    L('building', 'Building & improvement', 'fa', 1, 'sched', null, { src: 'Fixed assets' }),
    L('machinery', 'Machinery & equipment', 'fa', 1, 'sched', null, { src: 'Fixed assets' }),
    L('cip', 'Other / CIP', 'fa', 1, 'sched', null, { src: 'Fixed assets' }),
    L('grossPlant', 'Gross plant', 'fa', 1, 'calc', null, { sub: 1 }),
    L('accumDep', 'Less: accumulated depreciation', 'fa', -1, 'sched', null, { src: 'Prior + depreciation − disposals' }),
    L('netPPE', 'Net PP&E', 'fa', 1, 'calc', null, { total: 1 }),
    L('investments', 'Investments', 'nca', 1, 'in', F),
    L('dueFromSisterLT', 'Due from sister co. (non-operational / LT)', 'nca', 1, 'in', F),
    L('otherTangible', 'Other tangible assets', 'nca', 1, 'in', F),
    L('dta', 'Deferred tax asset', 'nca', 1, 'in', F),
    L('prepaids', 'Prepaids', 'nca', 1, 'in', F),
    L('goodwill', 'Goodwill', 'nca', 1, 'in', F),
    L('otherIntang', 'Other intangible assets', 'nca', 1, 'in', F),
    L('accumAmort', 'Less: accumulated amortization', 'nca', -1, 'sched', null, { src: 'Prior + impairment + amortization' }),
    L('netIntang', 'Net intangibles', 'nca', 1, 'calc', null, { sub: 1 }),
    L('totalAssets', 'TOTAL ASSETS', 'nca', 1, 'calc', null, { grand: 1 }),

    // ---- liabilities
    L('stdExisting', 'Short-term borrowing — existing', 'cl', 1, 'hist'),
    L('stdNew', 'Short-term borrowing — new (revolver)', 'cl', 1, 'sched', null, { src: 'Debt › revolver' }),
    L('cpSeniorExisting', 'CP senior debt — existing', 'cl', 1, 'sched', null, { src: 'Debt › existing tranches' }),
    L('cpSeniorNew', 'CP senior debt — new', 'cl', 1, 'sched', null, { src: 'Debt › new financing' }),
    L('cpLease', 'CP capital lease', 'cl', 1, 'sched', null, { src: 'Debt › leases' }),
    L('cpTax', 'CP tax liability', 'cl', 1, 'sched', null, { src: 'Debt › existing tranches (tax)' }),
    L('cpSubNew', 'CP subordinated debt — new', 'cl', 1, 'sched', null, { src: 'Debt › new financing' }),
    L('ap', 'Accounts payable', 'cl', 1, 'in', ['daysCogs', 'pctSales', 'value']),
    L('taxPayable', 'Taxes payable', 'cl', 1, 'in', ['pctTax', 'value', 'flat']),
    L('accruedExp', 'Accrued expenses', 'cl', 1, 'in', ['daysCogsSga', 'pctSales', 'value']),
    L('intPayable', 'Interest payable', 'cl', 1, 'in', F),
    L('divPayable', 'Dividends payable', 'cl', 1, 'in', ['pctDiv', 'value', 'flat']),
    L('downPay', 'Down payments (customer advances)', 'cl', 1, 'in', ['pctSales', 'value', 'flat']),
    L('dueToSisterOp', 'Due to sister co. (operational)', 'cl', 1, 'in', ['daysCogs', 'value', 'flat']),
    L('dueToSisterLT', 'Due to sister co. (non-operational / LT)', 'cl', 1, 'in', F),
    L('otherCL', 'Other current liabilities', 'cl', 1, 'in', F),
    L('tcl', 'Total current liabilities', 'cl', 1, 'calc', null, { total: 1 }),
    L('ltLease', 'LT lease obligation', 'ncl', 1, 'sched', null, { src: 'Debt › leases' }),
    L('ltSeniorExisting', 'LT senior debt — existing', 'ncl', 1, 'sched', null, { src: 'Debt › existing tranches' }),
    L('ltSeniorNew', 'LT senior debt — new', 'ncl', 1, 'sched', null, { src: 'Debt › new financing' }),
    L('ltSubNew', 'LT subordinated debt — new', 'ncl', 1, 'sched', null, { src: 'Debt › new financing' }),
    L('totalLTD', 'Total long-term debt', 'ncl', 1, 'calc', null, { sub: 1 }),
    L('ltTax', 'LT tax liability', 'ncl', 1, 'sched', null, { src: 'Debt › existing tranches (tax)' }),
    L('otherNCL1', 'Other non-current liabilities', 'ncl', 1, 'in', F),
    L('otherNCL2', 'Other non-current liabilities 2', 'ncl', 1, 'in', F),
    L('otherNCL3', 'Other non-current liabilities 3', 'ncl', 1, 'in', F),
    L('fundingGap', 'New money need (funding gap plug)', 'ncl', 1, 'calc'),
    L('totalLiab', 'TOTAL LIABILITIES', 'ncl', 1, 'calc', null, { total: 1 }),
    L('deferredTaxes', 'Deferred taxes', 'grey', 1, 'in', F),
    L('provisionTaxBal', 'Provision for tax (balance)', 'grey', 1, 'in', F),
    L('provisionBal', 'Provisions (balance)', 'grey', 1, 'sched', null, { src: 'Prior − provision line in P&L' }),
    L('minorityInt', 'Minority interest', 'grey', 1, 'in', F),
    L('otherGrey', 'Other grey-area item', 'grey', 1, 'in', F),
    L('totalGrey', 'Total grey area', 'grey', 1, 'calc', null, { sub: 1 }),
    L('pref', 'Preferred stock', 'eq', 1, 'in', F),
    L('common', 'Common stock', 'eq', 1, 'in', F),
    L('apic', 'Additional paid-in capital', 'eq', 1, 'in', F),
    L('reOpening', 'Retained earnings — opening', 'eq', 1, 'calc', null, { firstInput: 1 }),
    L('reClosing', 'Retained earnings — closing', 'eq', 1, 'calc', null, { sub: 1 }),
    L('treasury', 'Treasury stock (enter as negative)', 'eq', 1, 'in', F, { signed: 1 }),
    L('legal', 'Legal reserve', 'eq', 1, 'in', F),
    L('general', 'General reserves', 'eq', 1, 'in', F),
    L('otherReserves', 'Other equity reserves', 'eq', 1, 'in', F),
    L('totalEquity', 'TOTAL EQUITY', 'eq', 1, 'calc', null, { total: 1 }),
    L('totalLE', 'TOTAL LIABILITIES, GREY AREA & EQUITY', 'eq', 1, 'calc', null, { grand: 1 }),
    L('check', 'Balance check (assets − L&E)', 'eq', 1, 'calc', null, { check: 1 })
  ];
  // Every forecast line can also simply grow from last year: value = prior × (1 + rate).
  LINES.forEach(l => { if (l.kind === 'in' && l.methods && l.methods.indexOf('growth') < 0) l.methods = l.methods.concat('growth'); });
  const BY = {}; LINES.forEach(l => { BY[l.key] = l; });

  // ---------------------------------------------------------------- user-added line items
  // state.customLines = [{ id, name, place }]; each becomes an input line `c_<id>` placed after `after`
  // and summed into the matching total (and its change into the cash flow).
  const CUSTOM_PLACES = {
    // new lines default to "hold last year" so they never vanish from the forecast before a driver is set
    opex:  { st: 'is',  after: 'otherAmort',    sign: -1, methods: ['flat', 'pctSales', 'value', 'growth'], title: 'Operating cost (above EBIT)' },
    other: { st: 'is',  after: 'sundry2',       sign: 1, signed: 1, methods: ['flat', 'value', 'growth', 'pctSales'], title: 'Other income / (expense) (below EBIT)' },
    ca:    { st: 'ca',  after: 'accruedRev',    sign: 1, methods: ['flat', 'pctSales', 'value', 'growth'], title: 'Current asset' },
    nca:   { st: 'nca', after: 'prepaids',      sign: 1, methods: ['flat', 'value', 'growth', 'pctSales'], title: 'Non-current asset' },
    cl:    { st: 'cl',  after: 'otherCL',       sign: 1, methods: ['flat', 'pctSales', 'value', 'growth'], title: 'Current liability' },
    ncl:   { st: 'ncl', after: 'otherNCL3',     sign: 1, methods: ['flat', 'value', 'growth', 'pctSales'], title: 'Non-current liability' },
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
  const SECTIONS = { is: 'Income statement', memo: 'Market data', ca: 'Current assets', fa: 'Property, plant & equipment', nca: 'Other assets', cl: 'Current liabilities', ncl: 'Long-term liabilities', grey: 'Grey area', eq: 'Equity' };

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
   * Existing amortising tranches (LTD Runoff): LT_k = LT_{k-1} − CP_k; interest = (CP_k + LT_k + CP_{k-1}/2) × rate_k.
   * With `pik` (payment in kind) the year's interest is not paid in cash but added to the long-term principal.
   */
  function existingDebt(state, P) {
    const out = { cpSenior: zeros(P), ltSenior: zeros(P), cpTax: zeros(P), ltTax: zeros(P), interest: zeros(P), pik: zeros(P), tranches: [] };
    (state.debt.existing || []).forEach(t => {
      const cpIn = arr(t.cp, P);
      let ltPrev = num(t.lt0), cpPrev = num(t.cp0);
      const rows = { name: t.name, kind: t.kind, cp: zeros(P), lt: zeros(P), interest: zeros(P), repaid: zeros(P), rate: zeros(P), pik: zeros(P) };
      for (let k = 0; k < P; k++) {
        const r = rateAt(t, k);
        const cp = Math.min(Math.max(0, cpIn[k]), Math.max(0, ltPrev));
        let lt = ltPrev - cp;
        const interest = (cp + lt + cpPrev / 2) * r;
        if (t.pik) { lt += interest; rows.pik[k] = interest; }
        rows.cp[k] = cp; rows.lt[k] = lt; rows.repaid[k] = cpPrev; rows.rate[k] = r; rows.interest[k] = interest;
        ltPrev = lt; cpPrev = cp;
      }
      const tax = t.kind === 'tax';
      for (let k = 0; k < P; k++) {
        out[tax ? 'cpTax' : 'cpSenior'][k] += rows.cp[k];
        out[tax ? 'ltTax' : 'ltSenior'][k] += rows.lt[k];
        out.interest[k] += rows.interest[k];
        out.pik[k] += rows.pik[k];
      }
      out.tranches.push(rows);
    });
    return out;
  }

  /** Capital leases: interest = opening PV × imputed rate; principal = payment − interest − executory costs. */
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

  /** New financing: revolver balance × rate, plus drawn tranches amortised like existing debt. */
  function newFinance(state, P) {
    const nf = state.debt;
    const out = { revolver: arr(nf.revolver && nf.revolver.balance, P), revolverRate: zeros(P), cpSenior: zeros(P), ltSenior: zeros(P), cpSub: zeros(P), ltSub: zeros(P), interest: zeros(P), pik: zeros(P), tranches: [] };
    for (let k = 0; k < P; k++) {
      out.revolverRate[k] = rateAt(nf.revolver || {}, k);
      out.interest[k] += out.revolver[k] * out.revolverRate[k];
    }
    (nf.newDebt || []).forEach(t => {
      const draw = arr(t.draw, P), cpIn = arr(t.cp, P);
      let ltPrev = 0, cpPrev = 0;
      const rows = { name: t.name, sub: !!t.sub, cp: zeros(P), lt: zeros(P), interest: zeros(P), rate: zeros(P), pik: zeros(P) };
      for (let k = 0; k < P; k++) {
        const r = rateAt(t, k);
        const avail = ltPrev + Math.max(0, draw[k]);
        const cp = Math.min(Math.max(0, cpIn[k]), avail);
        let lt = avail - cp;
        const interest = (cp + lt + (k ? cpPrev / 2 : 0)) * r;
        if (t.pik) { lt += interest; rows.pik[k] = interest; out.pik[k] += interest; }
        rows.cp[k] = cp; rows.lt[k] = lt; rows.rate[k] = r; rows.interest[k] = interest;
        ltPrev = lt; cpPrev = cp;
        out[t.sub ? 'cpSub' : 'cpSenior'][k] += cp;
        out[t.sub ? 'ltSub' : 'ltSenior'][k] += lt;
        out.interest[k] += interest;
      }
      out.tranches.push(rows);
    });
    return out;
  }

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
    const Vv = {}; LL.forEach(l => { Vv[l.key] = zeros(N); });
    const hist = state.hist || {};
    // historical inputs
    LL.forEach(l => {
      if (l.kind === 'calc') return;
      const h = arr(hist[l.key], H);
      for (let i = 0; i < H; i++) Vv[l.key][i] = l.signed || l.raw ? h[i] : l.sign * Math.abs(h[i]);
    });
    Vv.reOpening[0] = num(hist.reOpening0);

    const fa = fixedAssets(state, P), ed = existingDebt(state, P), ls = leases(state, P), nf = newFinance(state, P), sg = segments(state, P, H);
    const A = state.assume || {};
    const a = (key, k) => { const x = A[key] || {}; return { m: x.method || BX[key].def, v: num(x.values && x.values[k]) }; };
    const S = Vv;

    function plugAndTotals(i, proj) {
      S.grossProfit[i] = S.sales[i] + S.cogs[i] + S.depCogs[i];
      S.ebit[i] = S.grossProfit[i] + sumKeys(S, ['depOpex', 'sga', 'provisions', 'rnd', 'goodwillImp', 'otherAmort'].concat(CK.opex), i);
      S.npbt[i] = S.ebit[i] + sumKeys(S, ['intExisting', 'intNew', 'provisionCharge', 'intIncome', 'divIncome', 'provisionTax', 'fx', 'sundry1', 'sundry2'].concat(CK.other), i);
    }
    function afterTax(i) {
      S.totalTax[i] = S.currentTax[i] + S.deferredTax[i];
      S.npat[i] = S.npbt[i] + S.totalTax[i];
      S.npaui[i] = S.npat[i] + sumKeys(S, ['minority', 'gainSale', 'unusual1', 'unusual2'], i);
    }
    function bsTotals(i, proj) {
      S.netAR[i] = S.ar[i] + S.allowance[i];
      S.totalInv[i] = sumKeys(S, ['rm', 'wip', 'fg', 'otherInv'], i);
      S.grossPlant[i] = sumKeys(S, ['land', 'building', 'machinery', 'cip'], i);
      S.netPPE[i] = S.grossPlant[i] + S.accumDep[i];
      S.netIntang[i] = S.goodwill[i] + S.otherIntang[i] + S.accumAmort[i];
      const caExPlug = S.cash[i] + S.mktSec[i] + S.netAR[i] + S.totalInv[i] + sumKeys(S, ['advPay', 'dueFromSisterOp', 'otherCA', 'accruedRev'].concat(CK.ca), i);
      const assetsExPlug = caExPlug + S.netPPE[i] + sumKeys(S, ['investments', 'dueFromSisterLT', 'otherTangible', 'dta', 'prepaids'].concat(CK.nca), i) + S.netIntang[i];
      S.tcl[i] = sumKeys(S, ['stdExisting', 'stdNew', 'cpSeniorExisting', 'cpSeniorNew', 'cpLease', 'cpTax', 'cpSubNew', 'ap', 'taxPayable', 'accruedExp', 'intPayable', 'divPayable', 'downPay', 'dueToSisterOp', 'dueToSisterLT', 'otherCL'].concat(CK.cl), i);
      S.totalLTD[i] = sumKeys(S, ['ltLease', 'ltSeniorExisting', 'ltSeniorNew', 'ltSubNew'], i);
      const liabExPlug = S.tcl[i] + S.totalLTD[i] + sumKeys(S, ['ltTax', 'otherNCL1', 'otherNCL2', 'otherNCL3'].concat(CK.ncl), i);
      S.totalGrey[i] = sumKeys(S, ['deferredTaxes', 'provisionTaxBal', 'provisionBal', 'minorityInt', 'otherGrey'], i);
      S.reClosing[i] = S.reOpening[i] + S.npaui[i] + S.prefDiv[i] + S.commonDiv[i] + S.otherAdj[i];
      S.totalEquity[i] = sumKeys(S, ['pref', 'common', 'apic', 'reClosing', 'treasury', 'legal', 'general', 'otherReserves'].concat(CK.eq), i);
      const leExPlug = liabExPlug + S.totalGrey[i] + S.totalEquity[i];
      if (proj) {
        S.fundingGap[i] = Math.max(0, assetsExPlug - leExPlug);
        S.excessSec[i] = Math.max(0, leExPlug - assetsExPlug);
      }
      S.tca[i] = caExPlug + S.excessSec[i];
      S.totalAssets[i] = assetsExPlug + S.excessSec[i];
      S.totalLiab[i] = liabExPlug + S.fundingGap[i];
      S.totalLE[i] = S.totalLiab[i] + S.totalGrey[i] + S.totalEquity[i];
      S.check[i] = S.totalAssets[i] - S.totalLE[i];
    }

    // historical totals
    for (let i = 0; i < H; i++) {
      if (i > 0) S.reOpening[i] = S.reClosing[i - 1];
      plugAndTotals(i, false); afterTax(i);
      S.chgRE[i] = S.npaui[i] + S.prefDiv[i] + S.commonDiv[i] + S.otherAdj[i];
      bsTotals(i, false);
    }

    // projections
    for (let k = 0; k < P; k++) {
      const i = H + k, p = i - 1;
      const proj = (key, base) => projectLine(key, i, k, base);
      function projectLine(key, i2, k2, base) {
        const { m, v } = a(key, k2), sign = BX[key].sign, prev = S[key][i2 - 1];
        switch (m) {
          case 'flat': return prev;
          case 'growth': return prev * (1 + v / 100);
          case 'value': return BX[key].signed || BX[key].raw ? v : sign * Math.abs(v);
          default: return sign * Math.abs(base(m)) * v / (m.indexOf('days') === 0 ? 365 : 100);
        }
      }
      // sales & direct costs
      S.sales[i] = sg.any && sg.sales[k] > 0 ? sg.sales[k] : proj('sales');
      const salesB = () => S.sales[i];
      S.cogs[i] = sg.any && sg.cogs[k] > 0 ? -sg.cogs[k] : proj('cogs', () => S.sales[i]);
      // fixed assets
      S.land[i] = S.land[p] + fa.addLand[k] - fa.landGbv[k];
      S.building[i] = S.building[p] + fa.addBuilding[k] - fa.bldGbv[k];
      S.machinery[i] = S.machinery[p] + fa.addMachinery[k] - fa.macGbv[k];
      S.cip[i] = S.cip[p] + fa.addCip[k] - fa.othGbv[k];
      const depBase = () => S.grossPlant[p] + fa.netBookAdditions[k];
      S.depCogs[i] = proj('depCogs', depBase);
      S.depOpex[i] = proj('depOpex', depBase);
      S.sga[i] = proj('sga', salesB); S.provisions[i] = proj('provisions', salesB); S.rnd[i] = proj('rnd', salesB);
      S.goodwill[i] = proj('goodwill'); S.otherIntang[i] = proj('otherIntang');
      S.goodwillImp[i] = proj('goodwillImp', () => S.goodwill[i]);
      S.otherAmort[i] = proj('otherAmort', () => S.otherIntang[i]);
      // financing schedules
      S.intExisting[i] = -(ed.interest[k] + ls.interest[k]);
      S.intNew[i] = -nf.interest[k];
      S.stdExisting[i] = 0; S.stdNew[i] = nf.revolver[k];
      S.cpSeniorExisting[i] = ed.cpSenior[k]; S.ltSeniorExisting[i] = ed.ltSenior[k];
      S.cpTax[i] = ed.cpTax[k]; S.ltTax[i] = ed.ltTax[k];
      S.cpLease[i] = ls.cp[k]; S.ltLease[i] = ls.lt[k];
      S.cpSeniorNew[i] = nf.cpSenior[k]; S.ltSeniorNew[i] = nf.ltSenior[k];
      S.cpSubNew[i] = nf.cpSub[k]; S.ltSubNew[i] = nf.ltSub[k];
      // other P&L
      S.mktSec[i] = proj('mktSec');
      ['provisionCharge', 'divIncome', 'provisionTax', 'fx', 'sundry1', 'sundry2', 'minority', 'unusual1', 'unusual2', 'otherAdj'].forEach(key => { S[key][i] = proj(key); });
      S.intIncome[i] = proj('intIncome', () => S.mktSec[i]);
      S.gainSale[i] = fa.gain[k];
      CK.opex.concat(CK.other).forEach(key => { S[key][i] = proj(key, salesB); }); // user-added P&L lines
      plugAndTotals(i, true);
      const taxable = S.npbt[i] - S.provisions[i];          // provisions are not deductible (template convention)
      const ct = a('currentTax', k), dt = a('deferredTax', k);
      S.currentTax[i] = ct.m === 'taxRate' ? (S.npbt[i] > 0 ? -ct.v / 100 * taxable : 0) : ct.m === 'growth' ? proj('currentTax') : -Math.abs(ct.v);
      S.deferredTax[i] = dt.m === 'taxRate' ? (S.npbt[i] > 0 ? -dt.v / 100 * (S.npbt[i] - S.goodwillImp[i]) : 0) : dt.m === 'growth' ? proj('deferredTax') : -Math.abs(dt.v);
      afterTax(i);
      S.pref[i] = proj('pref');
      S.prefDiv[i] = proj('prefDiv', () => S.pref[i]);
      const cd = a('commonDiv', k);
      S.commonDiv[i] = cd.m === 'payout' ? (S.npaui[i] > 0 ? -cd.v / 100 * S.npaui[i] : 0) : cd.m === 'growth' ? proj('commonDiv') : -Math.abs(cd.v);
      S.chgRE[i] = S.npaui[i] + S.prefDiv[i] + S.commonDiv[i] + S.otherAdj[i];
      S.stockPrice[i] = proj('stockPrice'); S.shares[i] = proj('shares');
      // working capital & other balances
      const cogsAbs = () => Math.abs(S.cogs[i]);
      S.cash[i] = proj('cash', salesB);
      S.ar[i] = proj('ar', salesB);
      S.allowance[i] = proj('allowance', () => S.ar[i]);
      ['rm', 'wip', 'fg', 'otherInv'].forEach(key => { S[key][i] = proj(key, m => m === 'pctSales' ? S.sales[i] : cogsAbs()); });
      S.advPay[i] = proj('advPay', cogsAbs);
      S.dueFromSisterOp[i] = proj('dueFromSisterOp', salesB);
      S.otherCA[i] = proj('otherCA', salesB); S.accruedRev[i] = proj('accruedRev', salesB);
      S.accumDep[i] = S.accumDep[p] + fa.accDepDisposed[k] + S.depCogs[i] + S.depOpex[i];
      ['investments', 'dueFromSisterLT', 'otherTangible', 'dta', 'prepaids'].forEach(key => { S[key][i] = proj(key); });
      S.accumAmort[i] = S.accumAmort[p] + S.goodwillImp[i] + S.otherAmort[i];
      S.ap[i] = proj('ap', m => m === 'pctSales' ? S.sales[i] : cogsAbs());
      S.taxPayable[i] = proj('taxPayable', () => S.totalTax[i]);
      S.accruedExp[i] = proj('accruedExp', m => m === 'pctSales' ? S.sales[i] : cogsAbs() + Math.abs(S.sga[i]));
      S.intPayable[i] = proj('intPayable');
      S.divPayable[i] = proj('divPayable', () => S.commonDiv[i]);
      S.downPay[i] = proj('downPay', salesB);
      S.dueToSisterOp[i] = proj('dueToSisterOp', cogsAbs);
      ['dueToSisterLT', 'otherCL', 'otherNCL1', 'otherNCL2', 'otherNCL3', 'deferredTaxes', 'provisionTaxBal', 'minorityInt', 'otherGrey', 'common', 'apic', 'treasury', 'legal', 'general', 'otherReserves'].forEach(key => { S[key][i] = proj(key); });
      S.provisionBal[i] = S.provisionBal[p] - S.provisionCharge[i];
      S.reOpening[i] = S.reClosing[p];
      CK.ca.concat(CK.nca, CK.cl, CK.ncl, CK.eq).forEach(key => { S[key][i] = proj(key, salesB); }); // user-added balances
      bsTotals(i, true);
    }

    const pik = zeros(N); for (let k = 0; k < P; k++) pik[H + k] = ed.pik[k] + nf.pik[k];
    const cf = cashFlow(S, N, pik, CK);
    const ratios = computeRatios(S, cf, N);
    const res = { H, P, N, years, V: S, cf, ratios, schedules: { fa, ed, ls, nf, sg }, lines: LL, by: BX };
    res.covenants = covenants(state, res);
    if (!opts.skipValuation) res.dcf = dcf(state, res);
    return res;
  }

  // ---------------------------------------------------------------- cash flow (template "Cash Flow" block)
  const CF_ROWS = [
    ['npaui', 'NPAUI'], ['lessIntIncome', '− Interest income'], ['lessDivIncome', '− Dividend income'], ['lessProvTax', '− Provision for tax'],
    ['lessFx', '− FX gain / (loss)'], ['lessSundry1', '− Sundry income / (expense)'], ['lessSundry2', '− Sundry income / (expense) 2'],
    ['addInterest', '+ Interest expense'], ['addProvision', '+ Provision (charge)'], ['addMinority', '+ Minority interest expense'],
    ['lessGainSale', '− Gain on sale of plant'], ['lessUnusual1', '− Other unusual item'], ['lessUnusual2', '− Other unusual item 2'],
    ['addCurrentTax', '+ Current income tax'], ['taxesPaid', '− Taxes paid'], ['addDeferredTax', '+ Deferred taxes'],
    ['nopat', 'NOPAT', 'total'], ['addAmort', '+ Impairment & other amortization'], ['addDep', '+ Depreciation'], ['copat', 'COPAT (cash operating profit after tax)', 'total'],
    ['chgAR', '+ Change in receivables'], ['chgInv', '+ Change in inventory'], ['chgAdv', '+ Change in advance payments'], ['chgDueFromOp', '+ Change due from sister co. (op.)'],
    ['chgAP', '+ Change in payables'], ['chgAccrued', '+ Change in accrued expenses'], ['chgDueToOp', '+ Change due to sister co. (op.)'], ['chgDownPay', '+ Change in down payments'],
    ['netChgWI', 'Net change in working investment', 'sub'],
    ['chgPrepaid', '+ Change in prepaid expenses'], ['chgOtherCA', '+ Change in other current assets'], ['chgAccruedRev', '+ Change in accrued revenue'],
    ['chgDueToLT', '+ Change due to sister co. (LT)'], ['chgOtherCL', '+ Change in other current liabilities'],
    ['chgCustomCur', '+ Change in your added current items'],
    ['cashAfterOps', 'Cash after current operations', 'total'],
    ['interestPaid', '− Interest expense'], ['chgIntPayable', '+ Change in interest payable'], ['cpExisting', '− CP LTD — existing'], ['cpNew', '− CP LTD — new'],
    ['cpLeasePaid', '− CP lease'], ['prefDivPaid', '− Preferred dividends'], ['pikAdded', '+ Interest added to principal (PIK, non-cash)'], ['totFinPayments', 'Total financing payments', 'sub'],
    ['cashBeforeLT', 'Cash before long-term uses', 'total'],
    ['netPlantExp', '− Net plant expenditures'], ['chgIntang', '+ Change in intangibles'], ['chgInvestments', '+ Change in investments'], ['chgMktSec', '+ Change in marketable securities'],
    ['fxCash', '+ FX gain / (loss)'], ['sundry1Cash', '+ Sundry income / (expense)'], ['sundry2Cash', '+ Sundry income / (expense) 2'],
    ['chgDueFromLT', '+ Change due from sister co. (LT)'], ['chgOtherTangible', '+ Change in other tangible assets'],
    ['chgOtherNCL1', '+ Change in other non-current liabilities'], ['chgOtherNCL2', '+ Change in other NCL 2'], ['chgOtherNCL3', '+ Change in other NCL 3'],
    ['unusual1Cash', '+ Other unusual item'], ['unusual2Cash', '+ Other unusual item 2'],
    ['chgCustomLT', '+ Change in your added long-term items'],
    ['cashBeforeFin', 'Cash before financing', 'total'],
    ['chgSTD', '+ Change in short-term debt'], ['chgLTD', '+ Change in long-term debt'], ['chgGap', '+ Change in new money need'], ['chgLease', '+ Change in lease obligations'],
    ['chgMinority', '+ Change in minority interest'], ['provisionCash', '+ Provisions'], ['chgOtherGrey', '+ Change in other grey-area item'],
    ['chgNetWorth', '+ Change in net worth'], ['commonDivPaid', '− Common dividends paid'],
    ['netCashFlow', 'NET CASH FLOW', 'grand'], ['chgCash', 'Change in balance-sheet cash'], ['reconcile', 'Reconciliation (should be 0)', 'check']
  ];

  function cashFlow(S, N, pik, CK) {
    pik = pik || zeros(N);
    CK = CK || { ca: [], nca: [], cl: [], ncl: [], eq: [] };
    const c = {}; CF_ROWS.forEach(r => { c[r[0]] = new Array(N).fill(NaN); });
    for (let i = 1; i < N; i++) {
      const p = i - 1, d = k => S[k][i] - S[k][p];
      c.npaui[i] = S.npaui[i];
      c.lessIntIncome[i] = -S.intIncome[i]; c.lessDivIncome[i] = -S.divIncome[i]; c.lessProvTax[i] = -S.provisionTax[i];
      c.lessFx[i] = -S.fx[i]; c.lessSundry1[i] = -S.sundry1[i]; c.lessSundry2[i] = -S.sundry2[i];
      c.addInterest[i] = -(S.intExisting[i] + S.intNew[i]); c.addProvision[i] = -S.provisionCharge[i]; c.addMinority[i] = -S.minority[i];
      c.lessGainSale[i] = -S.gainSale[i]; c.lessUnusual1[i] = -S.unusual1[i]; c.lessUnusual2[i] = -S.unusual2[i];
      c.addCurrentTax[i] = -S.currentTax[i]; c.addDeferredTax[i] = -S.deferredTax[i];
      c.taxesPaid[i] = -c.addCurrentTax[i] - c.addDeferredTax[i] + d('taxPayable') + d('deferredTaxes') - d('dta') + (d('provisionTaxBal') + S.provisionTax[i])
        - S.cpTax[p] + (S.cpTax[i] + S.ltTax[i] - S.ltTax[p]);
      c.nopat[i] = ['npaui', 'lessIntIncome', 'lessDivIncome', 'lessProvTax', 'lessFx', 'lessSundry1', 'lessSundry2', 'addInterest', 'addProvision', 'addMinority', 'lessGainSale', 'lessUnusual1', 'lessUnusual2', 'addCurrentTax', 'taxesPaid', 'addDeferredTax'].reduce((s, k) => s + c[k][i], 0);
      c.addAmort[i] = -S.goodwillImp[i] - S.otherAmort[i];
      c.addDep[i] = -S.depCogs[i] - S.depOpex[i];
      c.copat[i] = c.nopat[i] + c.addAmort[i] + c.addDep[i];
      c.chgAR[i] = -d('netAR'); c.chgInv[i] = -d('totalInv'); c.chgAdv[i] = -d('advPay'); c.chgDueFromOp[i] = -d('dueFromSisterOp');
      c.chgAP[i] = d('ap'); c.chgAccrued[i] = d('accruedExp'); c.chgDueToOp[i] = d('dueToSisterOp'); c.chgDownPay[i] = d('downPay');
      c.netChgWI[i] = ['chgAR', 'chgInv', 'chgAdv', 'chgDueFromOp', 'chgAP', 'chgAccrued', 'chgDueToOp', 'chgDownPay'].reduce((s, k) => s + c[k][i], 0);
      c.chgPrepaid[i] = -d('prepaids'); c.chgOtherCA[i] = -d('otherCA'); c.chgAccruedRev[i] = -d('accruedRev');
      c.chgDueToLT[i] = d('dueToSisterLT'); c.chgOtherCL[i] = d('otherCL');
      const sumD = keys => keys.reduce((s, k) => s + d(k), 0);
      c.chgCustomCur[i] = -sumD(CK.ca) + sumD(CK.cl);
      c.chgCustomLT[i] = -sumD(CK.nca) + sumD(CK.ncl);
      c.cashAfterOps[i] = c.copat[i] + c.netChgWI[i] + c.chgPrepaid[i] + c.chgOtherCA[i] + c.chgAccruedRev[i] + c.chgDueToLT[i] + c.chgOtherCL[i] + c.chgCustomCur[i];
      c.interestPaid[i] = S.intExisting[i] + S.intNew[i]; c.chgIntPayable[i] = d('intPayable');
      c.cpExisting[i] = -S.cpSeniorExisting[p]; c.cpNew[i] = -S.cpSeniorNew[p] - S.cpSubNew[p]; c.cpLeasePaid[i] = -S.cpLease[p];
      c.prefDivPaid[i] = S.prefDiv[i];
      c.pikAdded[i] = pik[i]; // capitalised interest is expensed but not paid in cash
      c.totFinPayments[i] = c.interestPaid[i] + c.chgIntPayable[i] + c.cpExisting[i] + c.cpNew[i] + c.cpLeasePaid[i] + c.prefDivPaid[i] + c.pikAdded[i];
      c.cashBeforeLT[i] = c.cashAfterOps[i] + c.totFinPayments[i];
      c.netPlantExp[i] = -(d('netPPE') - S.depCogs[i] - S.depOpex[i]) + S.gainSale[i];
      c.chgIntang[i] = -(d('netIntang') - S.goodwillImp[i] - S.otherAmort[i]);
      c.chgInvestments[i] = -d('investments') + S.divIncome[i];
      c.chgMktSec[i] = -(d('mktSec') + d('excessSec')) + S.intIncome[i];
      c.fxCash[i] = S.fx[i]; c.sundry1Cash[i] = S.sundry1[i]; c.sundry2Cash[i] = S.sundry2[i];
      c.chgDueFromLT[i] = -d('dueFromSisterLT'); c.chgOtherTangible[i] = -d('otherTangible');
      c.chgOtherNCL1[i] = d('otherNCL1'); c.chgOtherNCL2[i] = d('otherNCL2'); c.chgOtherNCL3[i] = d('otherNCL3');
      c.unusual1Cash[i] = S.unusual1[i]; c.unusual2Cash[i] = S.unusual2[i];
      c.cashBeforeFin[i] = c.cashBeforeLT[i] + ['netPlantExp', 'chgIntang', 'chgInvestments', 'chgMktSec', 'fxCash', 'sundry1Cash', 'sundry2Cash', 'chgDueFromLT', 'chgOtherTangible', 'chgOtherNCL1', 'chgOtherNCL2', 'chgOtherNCL3', 'unusual1Cash', 'unusual2Cash', 'chgCustomLT'].reduce((s, k) => s + c[k][i], 0);
      c.chgSTD[i] = d('stdExisting') + d('stdNew');
      c.chgLTD[i] = S.cpSeniorExisting[i] + S.cpSeniorNew[i] + S.cpSubNew[i] + d('ltSeniorExisting') + d('ltSeniorNew') + d('ltSubNew') - pik[i];
      c.chgGap[i] = d('fundingGap');
      c.chgLease[i] = S.cpLease[i] + d('ltLease');
      c.chgMinority[i] = d('minorityInt') + S.minority[i];
      c.provisionCash[i] = d('provisionBal') + S.provisionCharge[i];
      c.chgOtherGrey[i] = d('otherGrey');
      c.chgNetWorth[i] = ['pref', 'common', 'apic', 'treasury', 'legal', 'general', 'otherReserves'].concat(CK.eq).reduce((s, k) => s + d(k), 0) + S.otherAdj[i];
      c.commonDivPaid[i] = -S.divPayable[p] + S.commonDiv[i] + S.divPayable[i];
      c.netCashFlow[i] = c.cashBeforeFin[i] + ['chgSTD', 'chgLTD', 'chgGap', 'chgLease', 'chgMinority', 'provisionCash', 'chgOtherGrey', 'chgNetWorth', 'commonDivPaid'].reduce((s, k) => s + c[k][i], 0);
      c.chgCash[i] = d('cash');
      c.reconcile[i] = c.netCashFlow[i] - c.chgCash[i];
    }
    return c;
  }

  // ---------------------------------------------------------------- fact sheet ratios
  // fmt: pct | x | days | num
  const RATIO_GROUPS = [
    ['Debt service', [
      ['nopatLessFin', 'NOPAT − financing payments', 'num'], ['nopatLessFinDiv', 'NOPAT − (fin. payments + common div.)', 'num'],
      ['nopatCov', 'NOPAT / financing payments', 'x'], ['nopatDivCov', 'NOPAT / (fin. payments + common div.)', 'x'],
      ['copatCov', 'COPAT / financing payments', 'x'], ['copatDivCov', 'COPAT / (fin. payments + common div.)', 'x']]],
    ['DuPont', [
      ['ros', 'Return on sales (NPAT / sales)', 'pct'], ['assetUtil', 'Asset utilisation (sales / TA)', 'x'], ['taToEquity', 'Total assets / equity', 'x'],
      ['roe', 'Return on equity', 'pct'], ['roa', 'Return on assets', 'pct']]],
    ['Profitability', [
      ['cogsPct', 'COGS / sales', 'pct'], ['gpm', 'Gross profit / sales', 'pct'], ['sgaPct', 'SG&A / sales', 'pct'], ['provPct', 'Provisions / sales', 'pct'],
      ['rndPct', 'R&D / sales', 'pct'], ['opm', 'Operating profit margin', 'pct'], ['npbtPct', 'NPBT / sales', 'pct'], ['npatPct', 'NPAT / sales', 'pct'],
      ['npauiPct', 'NPAUI / sales', 'pct'], ['eps', 'Earnings per share', 'num2'], ['payout', 'Dividends / NPAUI', 'pct'],
      ['ebitdPct', 'EBITD / sales', 'pct'], ['ebitdaPct', 'EBITDA / sales', 'pct'], ['taxRate', 'Taxes / NPBT', 'pct']]],
    ['Asset efficiency', [
      ['wi', 'Working investment', 'num'], ['wiChg', '% change working investment', 'pct'], ['wiRev', 'Working investment / revenue', 'pct'],
      ['arDays', 'A/R days on hand', 'days'], ['dueFromDays', 'Due from sister co. days', 'days'], ['apDays', 'A/P days on hand', 'days'],
      ['invDays', 'Total inventory days', 'days'], ['rmDays', 'Raw material days', 'days'], ['wipDays', 'WIP days', 'days'], ['fgDays', 'Finished goods days', 'days'],
      ['otherInvDays', 'Other inventory days', 'days'], ['accruedDays', 'Accrued expense days', 'days'], ['advDays', 'Advance payments days', 'days'],
      ['downDays', 'Down payments days', 'days'], ['dueToDays', 'Due to sister co. days', 'days'],
      ['grossPlantTurn', 'Avg gross plant turnover', 'x'], ['netPlantTurn', 'Avg net plant turnover', 'x'], ['plantLife', 'Gross plant life (yrs)', 'num1'],
      ['plantUsed', 'Plant used (yrs)', 'num1'], ['plantRemaining', 'Plant life remaining (yrs)', 'num1']]],
    ['Liquidity & leverage', [
      ['current', 'Current ratio', 'x'], ['nwc', 'Net working capital', 'num'], ['quick', 'Quick ratio', 'x'], ['caToTl', 'Coverage (CA / TL)', 'x'],
      ['tlToTnw', 'Total liabilities / tangible NW', 'x'], ['tlToNw', 'Total liabilities / net worth', 'x'], ['debtEquity', 'Debt / equity', 'x'],
      ['assetLev', 'Asset leverage', 'x'], ['debtToCap', 'Funded debt / total capital', 'pct'],
      ['icEbitda', 'Interest coverage — EBITDA', 'x'], ['icEbitd', 'Interest coverage — EBITD', 'x'], ['icEbit', 'Interest coverage — EBIT', 'x'],
      ['icFcf', 'Interest coverage — FCF', 'x'], ['fccStd', 'Fixed charge coverage — FCF (with STD)', 'x'], ['fccNoStd', 'Fixed charge coverage — FCF (w/o STD)', 'x'],
      ['netDebtEbitda', 'Net debt / EBITDA', 'x']]],
    ['Financial structure', [
      ['pStd', '% short-term debt', 'pct'], ['pSpont', '% spontaneous financing', 'pct'], ['pLtd', '% long-term debt', 'pct'], ['pNw', '% net worth', 'pct'],
      ['pOncl', '% other non-current liabilities', 'pct'], ['pOcl', '% other current liabilities', 'pct'], ['pGrey', '% grey area', 'pct'], ['pTotal', 'Total', 'pct'],
      ['ltCap', 'Long-term capital', 'num'], ['pSenior', '% senior LTD', 'pct'], ['pLease', '% LT lease', 'pct'], ['pSub', '% subordinated LTD', 'pct'],
      ['pPref', '% preferred stock', 'pct'], ['pCommon', '% common equity', 'pct'], ['pOtherEq', '% other equity', 'pct']]],
    ['Growth', [
      ['assetGrowth', 'Asset growth', 'pct'], ['salesGrowth', 'Sales growth', 'pct'], ['niGrowth', 'Net income growth', 'pct'], ['sgr', 'Self-sustainable growth rate', 'pct']]]
  ];
  const RATIO_INDEX = {}; RATIO_GROUPS.forEach(g => g[1].forEach(r => { RATIO_INDEX[r[0]] = { label: r[1], fmt: r[2], group: g[0] }; }));

  function fundedDebt(S, i) {
    return sumKeys(S, ['stdExisting', 'stdNew', 'cpSeniorExisting', 'cpSeniorNew', 'cpLease', 'cpSubNew'], i) + S.totalLTD[i] + S.fundingGap[i];
  }

  function computeRatios(S, c, N) {
    const R = {}; Object.keys(RATIO_INDEX).forEach(k => { R[k] = new Array(N).fill(NaN); });
    for (let i = 0; i < N; i++) {
      const s = S.sales[i], g = k => S[k][i], has = i > 0;
      const intExp = g('intExisting') + g('intNew');
      const dep = g('depCogs') + g('depOpex'), amort = g('goodwillImp') + g('otherAmort');
      const ebitda = g('ebit') - dep - amort, ebitd = g('ebit') - dep;
      if (has) {
        const fin = c.totFinPayments[i], cdiv = c.commonDivPaid[i];
        R.nopatLessFin[i] = c.nopat[i] + fin; R.nopatLessFinDiv[i] = c.nopat[i] + fin + cdiv;
        R.nopatCov[i] = div(c.nopat[i], -fin); R.nopatDivCov[i] = div(c.nopat[i], -(fin + cdiv));
        R.copatCov[i] = div(c.copat[i], -fin); R.copatDivCov[i] = div(c.copat[i], -(fin + cdiv));
      }
      R.ros[i] = div(g('npat'), s); R.assetUtil[i] = div(s, g('totalAssets')); R.taToEquity[i] = div(g('totalAssets'), g('totalEquity'));
      R.roe[i] = R.ros[i] * R.assetUtil[i] * R.taToEquity[i]; R.roa[i] = div(g('npat'), g('totalAssets'));
      R.cogsPct[i] = div(-g('cogs'), s); R.gpm[i] = div(g('grossProfit'), s); R.sgaPct[i] = div(-g('sga'), s); R.provPct[i] = div(-g('provisions'), s);
      R.rndPct[i] = div(-g('rnd'), s); R.opm[i] = div(g('ebit'), s); R.npbtPct[i] = div(g('npbt'), s); R.npatPct[i] = div(g('npat'), s); R.npauiPct[i] = div(g('npaui'), s);
      R.eps[i] = div(g('npaui'), g('shares')); R.payout[i] = div(-g('prefDiv') - g('commonDiv'), g('npaui'));
      R.ebitdPct[i] = div(ebitd, s); R.ebitdaPct[i] = div(ebitda, s); R.taxRate[i] = div(-g('totalTax'), g('npbt'));
      const wi = g('netAR') + g('totalInv') + g('advPay') + g('dueFromSisterOp') - (g('ap') + g('accruedExp') + g('downPay') + g('dueToSisterOp'));
      R.wi[i] = wi; if (has) R.wiChg[i] = div(wi, R.wi[i - 1]) - 1; R.wiRev[i] = div(wi, s);
      const cg = -g('cogs');
      R.arDays[i] = div(g('ar'), s) * 365; R.dueFromDays[i] = div(g('dueFromSisterOp'), s) * 365; R.apDays[i] = div(g('ap'), cg) * 365;
      R.invDays[i] = div(g('totalInv'), cg) * 365; R.rmDays[i] = div(g('rm'), cg) * 365; R.wipDays[i] = div(g('wip'), cg) * 365; R.fgDays[i] = div(g('fg'), cg) * 365;
      R.otherInvDays[i] = div(g('otherInv'), cg) * 365; R.accruedDays[i] = div(g('accruedExp'), cg - g('sga')) * 365; R.advDays[i] = div(g('advPay'), cg) * 365;
      R.downDays[i] = div(g('downPay'), s) * 365; R.dueToDays[i] = div(g('dueToSisterOp'), cg) * 365;
      if (has) {
        R.grossPlantTurn[i] = div(s, (S.grossPlant[i - 1] + g('grossPlant')) / 2); R.netPlantTurn[i] = div(s, (S.netPPE[i - 1] + g('netPPE')) / 2);
      }
      R.plantLife[i] = div(g('grossPlant'), -dep); R.plantUsed[i] = div(-g('accumDep'), -dep); R.plantRemaining[i] = div(g('netPPE'), -dep);
      R.current[i] = div(g('tca'), g('tcl')); R.nwc[i] = g('tca') - g('tcl');
      R.quick[i] = div(g('cash') + g('mktSec') + g('excessSec') + g('netAR'), g('tcl')); R.caToTl[i] = div(g('tca'), g('totalLiab'));
      R.tlToTnw[i] = div(g('totalLiab'), g('totalEquity') - g('netIntang')); R.tlToNw[i] = div(g('totalLiab'), g('totalEquity'));
      const fd = fundedDebt(S, i);
      R.debtEquity[i] = div(fd, g('totalEquity')); R.assetLev[i] = div(g('totalAssets'), g('totalEquity')); R.debtToCap[i] = div(fd, fd + g('totalEquity'));
      R.icEbitda[i] = div(ebitda, -intExp); R.icEbitd[i] = div(ebitd, -intExp); R.icEbit[i] = div(g('ebit'), -intExp);
      if (has) {
        R.icFcf[i] = div(g('ebit') + c.netPlantExp[i] - c.netChgWI[i] - dep, -intExp);
        const tr = div(-g('totalTax'), g('npbt')), gross = t => (isFinite(t) && t < 1 ? 1 - t : 1);
        const fcf = g('ebit') + c.netPlantExp[i] - c.netChgWI[i] - dep - amort;
        R.fccStd[i] = Math.abs(div(fcf, -intExp + (-g('prefDiv') - c.chgSTD[i] - c.chgLTD[i]) / gross(tr)));
        R.fccNoStd[i] = Math.abs(div(fcf, -intExp + (-g('prefDiv') - c.chgLTD[i]) / gross(tr)));
      }
      R.netDebtEbitda[i] = div(fd - g('cash') - g('mktSec') - g('excessSec'), ebitda);
      const ta = g('totalAssets');
      R.pStd[i] = div(g('stdExisting') + g('stdNew'), ta);
      R.pSpont[i] = div(g('ap') + g('accruedExp') + g('downPay') + g('dueToSisterOp'), ta);
      R.pLtd[i] = div(sumKeys(S, ['cpSeniorExisting', 'cpSeniorNew', 'cpLease', 'cpSubNew'], i) + g('totalLTD') + g('fundingGap'), ta);
      R.pNw[i] = div(g('totalEquity'), ta);
      R.pOncl[i] = div(g('otherNCL1') + g('otherNCL2') + g('otherNCL3') + g('ltTax'), ta);
      R.pOcl[i] = div(g('taxPayable') + g('intPayable') + g('divPayable') + g('dueToSisterLT') + g('otherCL') + g('cpTax'), ta);
      R.pGrey[i] = div(g('totalGrey'), ta);
      R.pTotal[i] = ['pStd', 'pSpont', 'pLtd', 'pNw', 'pOncl', 'pOcl', 'pGrey'].reduce((x, k) => x + (isFinite(R[k][i]) ? R[k][i] : 0), 0);
      const ltc = sumKeys(S, ['cpSeniorExisting', 'cpSeniorNew', 'cpLease', 'cpTax', 'cpSubNew', 'ltLease', 'ltSeniorExisting', 'ltSeniorNew', 'ltSubNew', 'ltTax', 'fundingGap', 'pref', 'common', 'apic', 'reClosing', 'treasury', 'legal', 'general', 'otherReserves'], i);
      R.ltCap[i] = ltc;
      R.pSenior[i] = div(g('cpSeniorExisting') + g('cpSeniorNew') + g('ltSeniorExisting') + g('ltSeniorNew') + g('fundingGap'), ltc);
      R.pLease[i] = div(g('cpLease') + g('ltLease'), ltc);
      R.pSub[i] = div(g('cpTax') + g('cpSubNew') + g('ltTax') + g('ltSubNew'), ltc);
      R.pPref[i] = div(g('pref'), ltc); R.pCommon[i] = div(g('common') + g('apic') + g('reClosing'), ltc);
      R.pOtherEq[i] = div(g('treasury') + g('legal') + g('general') + g('otherReserves'), ltc);
      if (has) {
        R.assetGrowth[i] = div(ta, S.totalAssets[i - 1]) - 1; R.salesGrowth[i] = div(s, S.sales[i - 1]) - 1; R.niGrowth[i] = div(g('npaui'), S.npaui[i - 1]) - 1;
      }
      R.sgr[i] = R.roe[i] * (1 - (isFinite(R.payout[i]) ? R.payout[i] : 0));
    }
    return R;
  }

  function covenants(state, res) {
    return (state.covenants || []).map(cv => {
      const series = res.ratios[cv.metric] || [];
      const meta = RATIO_INDEX[cv.metric] || { fmt: 'x' };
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
    const r = v.waccOverride !== undefined && v.waccOverride !== '' && v.waccOverride !== null ? num(v.waccOverride) / 100 : w.wacc;
    const t = num(v.taxRate) / 100, g = num(v.growth) / 100, mid = !!v.midYear;
    const rows = { year: [], ebit: [], taxOnEbit: [], nopat: [], da: [], capex: [], chgWC: [], fcff: [], factor: [], pv: [], ebitda: [] };
    for (let k = 0; k < P; k++) {
      const i = H + k;
      const ebit = S.ebit[i], da = -(S.depCogs[i] + S.depOpex[i] + S.goodwillImp[i] + S.otherAmort[i]);
      const capex = cf.netPlantExp[i] + cf.chgIntang[i];
      // operating working capital only (non-operational sister-company balances are treated as financing)
      const chgWC = cf.netChgWI[i] + cf.chgPrepaid[i] + cf.chgOtherCA[i] + cf.chgAccruedRev[i] + cf.chgOtherCL[i] + cf.chgCustomCur[i];
      const tax = ebit > 0 ? -ebit * t : 0;
      const fcff = ebit + tax + da + capex + chgWC;
      const n = k + 1 - (mid ? 0.5 : 0), factor = 1 / Math.pow(1 + r, n);
      rows.year.push(res.years[i]); rows.ebit.push(ebit); rows.taxOnEbit.push(tax); rows.nopat.push(ebit + tax); rows.da.push(da);
      rows.capex.push(capex); rows.chgWC.push(chgWC); rows.fcff.push(fcff); rows.factor.push(factor); rows.pv.push(fcff * factor); rows.ebitda.push(ebit + da);
    }
    const last = P - 1, fcffN = rows.fcff[last], ebitdaN = rows.ebitda[last];
    let tv, impliedMultiple, impliedGrowth;
    if (v.terminal === 'exit') {
      tv = ebitdaN * num(v.exitMultiple);
      impliedGrowth = (tv * r - fcffN) / (tv + fcffN);
    } else {
      tv = r > g ? fcffN * (1 + g) / (r - g) : NaN;
      impliedMultiple = div(tv, ebitdaN);
    }
    const tvFactor = 1 / Math.pow(1 + r, P);
    const pvTV = tv * tvFactor;
    const sumPV = rows.pv.reduce((a, b) => a + b, 0);
    const ev = sumPV + pvTV;
    // bridge at the valuation date (last historical year end)
    const b = H - 1;
    const debt = fundedDebt(S, b);
    const cash = S.cash[b] + S.mktSec[b] + S.excessSec[b];
    const minority = S.minorityInt[b], pref = S.pref[b];
    const invest = v.addInvestments ? S.investments[b] + S.dueFromSisterLT[b] : 0;
    const equity = ev - debt + cash - minority - pref + invest;
    const shares = S.shares[b], price = S.stockPrice[b];
    const perShare = div(equity, shares);
    return {
      wacc: r, waccBuild: w, g, terminal: v.terminal === 'exit' ? 'exit' : 'gordon', exitMultiple: num(v.exitMultiple), midYear: mid,
      rows, tv, pvTV, sumPV, ev, tvShare: div(pvTV, ev), impliedMultiple, impliedGrowth,
      bridge: { debt, cash, minority, pref, invest, equity }, shares, price, perShare, upside: div(perShare, price) - 1,
      valuationYear: res.years[b]
    };
  }

  /** Equity value per share across WACC × (growth or exit multiple) shifts. */
  function dcfSensitivity(state, res, waccSteps, termSteps) {
    const base = dcf(state, res);
    const exit = base.terminal === 'exit';
    return {
      wacc: waccSteps.map(d => base.wacc + d / 100),
      term: termSteps.map(d => (exit ? base.exitMultiple + d : base.g + d / 100)),
      exit,
      grid: waccSteps.map(dw => termSteps.map(dt => {
        const o = { waccOverride: (base.wacc * 100 + dw) };
        if (exit) o.exitMultiple = base.exitMultiple + dt; else o.growth = base.g * 100 + dt;
        return dcf(state, res, o).perShare;
      }))
    };
  }

  // ---------------------------------------------------------------- historical averages (assumption hints)
  function histAverage(res, key, method) {
    const { H, V: S } = res, x = S[key];
    const vals = [];
    const push = (num_, den, mult) => { if (den && isFinite(den) && den !== 0) vals.push(Math.abs(num_) / Math.abs(den) * mult); };
    if (method === 'growth') {
      // CAGR of the magnitude (expenses are stored negative); needs the same sign at both ends
      let f = -1; for (let i = 0; i < H; i++) if (x[i] !== 0) { f = i; break; }
      if (f >= 0 && H - 1 > f && x[H - 1] !== 0 && Math.sign(x[f]) === Math.sign(x[H - 1])) return (Math.pow(x[H - 1] / x[f], 1 / (H - 1 - f)) - 1) * 100;
      return NaN;
    }
    const L = (res.by || BY)[key] || {};
    if (method === 'value' || method === 'flat') return L.signed || L.raw ? x[H - 1] : Math.abs(x[H - 1]);
    for (let i = 0; i < H; i++) {
      const g = k => S[k][i];
      switch (method) {
        case 'pctSales': push(x[i], g('sales'), 100); break;
        case 'pctCogs': push(x[i], g('cogs'), 100); break;
        case 'daysSales': push(x[i], g('sales'), 365); break;
        case 'daysCogs': push(x[i], g('cogs'), 365); break;
        case 'daysCogsSga': push(x[i], Math.abs(g('cogs')) + Math.abs(g('sga')), 365); break;
        case 'pctGrossPlant': push(x[i], g('grossPlant'), 100); break;
        case 'pctGoodwill': push(x[i], g('goodwill'), 100); break;
        case 'pctOtherIntang': push(x[i], g('otherIntang'), 100); break;
        case 'pctAR': push(x[i], g('ar'), 100); break;
        case 'taxRate': if (g('npbt') > 0) push(x[i], g('npbt'), 100); break;
        case 'payout': if (g('npaui') > 0) push(x[i], g('npaui'), 100); break;
        case 'coupon': push(x[i], g('pref'), 100); break;
        case 'rateSecurities': push(x[i], g('mktSec'), 100); break;
        case 'pctTax': push(x[i], g('totalTax'), 100); break;
        case 'pctDiv': push(x[i], g('commonDiv'), 100); break;
      }
    }
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : NaN;
  }

  return {
    LINES, BY, SECTIONS, METHODS: M, PCT_METHODS, CF_ROWS, RATIO_GROUPS, RATIO_INDEX,
    dims, run, dcf, dcfSensitivity, wacc, histAverage, fundedDebt, CUSTOM_PLACES, customLines, linesFor, byFor
  };
});
