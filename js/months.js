/* Monthly cash: one forecast year split into twelve months.
   Every row adds up to the yearly forecast, so December always ends on the forecast's year-end cash.
   - sales and direct costs follow the season (100 = a normal month); a new business also climbs to full sales over its first months
   - what customers owe, stock and what is owed to suppliers follow the months they come from, using the forecast's own days
   - equipment, new loans and last year's unpaid tax fall in the month chosen; everything else is spread evenly
   Choices are kept in state.monthly = { season: [12], buy, loan, tax } (months 1–12). */
(function (root) {
  'use strict';
  const L = (en, ar) => (root.SVI18n ? root.SVI18n.L(en, ar) : en);
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const M12 = Array.from({ length: 12 }, (_, m) => m);
  const NAMES = () => L('Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec', 'يناير,فبراير,مارس,أبريل,مايو,يونيو,يوليو,أغسطس,سبتمبر,أكتوبر,نوفمبر,ديسمبر').split(',');
  const DEF = { buy: 1, loan: 1, tax: 4 };
  const pick = (state, k) => { const v = Math.round(num((state.monthly || {})[k])); return v >= 1 && v <= 12 ? v : DEF[k]; };
  const season = state => M12.map(m => { const v = ((state.monthly || {}).season || [])[m]; return v === '' || v == null || !isFinite(+v) ? 100 : Math.max(0, +v); });
  const rampOf = (state, k) => (k === 0 && (state.meta || {}).startup ? Math.max(1, Math.min(12, Math.round(num((state.idea || {}).ramp)) || 1)) : 1);

  /** Share of the year's sales made in each month. */
  function weights(state, k) {
    const ramp = rampOf(state, k), w = season(state).map((s, m) => s * Math.min(1, (m + 1) / ramp)), t = w.reduce((a, b) => a + b, 0);
    return t > 0 ? w.map(x => x / t) : M12.map(() => 1 / 12);
  }

  /** k: forecast year (0 = first). over: { buy } tries another month without changing the model. */
  function build(state, res, k, over) {
    const V = res.V, cf = res.cf, i = res.H + k, p = i - 1, w = weights(state, k), at = Object.assign({ buy: pick(state, 'buy'), loan: pick(state, 'loan'), tax: pick(state, 'tax') }, over || {});
    const even = x => M12.map(() => x / 12), on = (x, month) => M12.map(m => (m === month - 1 ? x : 0)), shape = x => w.map(s => x * s);
    const net = j => V.cash[j] + V.mktSec[j] + V.excessSec[j] - V.fundingGap[j];
    /** Month-end balances (13 values, opening first) of money tied to a yearly flow: the last (or next) few months of it, corrected to start and end on the forecast's balances. */
    const balance = (open, close, flow, before, ahead) => {
      const f = shape(flow), len = flow > 0 ? Math.min(12, close / flow * 12) : 0;
      const month = m => (m < 0 ? before / 12 : m > 11 ? f[m - 12] : f[m]);
      const raw = []; for (let e = 0; e <= 12; e++) { let s = 0; for (let q = 0; q < len; q++) s += month(ahead ? e + q : e - 1 - q) * Math.min(1, len - q); raw.push(s); }
      return raw.map((x, e) => (e === 0 ? open : e === 12 ? close : Math.max(0, x + (open - raw[0]) * (1 - e / 12) + (close - raw[12]) * e / 12)));
    };
    const steps = b => M12.map(m => b[m + 1] - b[m]), add = (...a) => M12.map(m => a.reduce((s, x) => s + x[m], 0)), minus = a => a.map(x => -x);
    const sales = V.sales[i], cogs = -V.cogs[i], sp = V.sales[p], cp = -V.cogs[p];
    const customers = add(shape(sales), minus(steps(balance(V.ar[p], V.ar[i], sales, sp))), even(cf.chgDownPay[i]));
    const suppliers = add(minus(shape(cogs)), minus(steps(balance(V.inventory[p], V.inventory[i], cogs, cp, true))), steps(balance(V.ap[p], V.ap[i], cogs, cp)), even(cf.chgAdv[i]));
    const opex = V.ebit[i] - V.grossProfit[i] - V.depOpex[i] - V.otherAmort[i];
    const running = even(opex + cf.chgAccrued[i]);
    const oldTax = Math.max(0, V.taxPayable[p]), taxAll = V.currentTax[i] + cf.chgTaxPay[i], due = Math.min(oldTax, Math.max(0, -taxAll));
    const tax = add(on(-due, at.tax), even(taxAll + due));
    const interest = even(V.interest[i] + V.intIncome[i] + cf.addPik[i]);
    const equipment = on(cf.capex[i] + cf.chgIntang[i], at.buy);
    const drawn = ((state.debt || {}).newDebt || []).reduce((s, t) => s + Math.max(0, num((t.draw || [])[k])), 0);
    const loans = on(drawn, at.loan), repaid = even(cf.chgDebt[i] - drawn);
    const owner = add(even(V.commonDiv[i]), on(cf.equityIssued[i], 1));
    const rows = [
      { key: 'customers', t: L('Received from customers', 'المحصل من العملاء'), v: customers }, { key: 'suppliers', t: L('Paid for goods and materials', 'المدفوع للبضائع والخامات'), v: suppliers },
      { key: 'running', t: L('Running costs', 'المصروفات التشغيلية'), v: running }, { key: 'tax', t: L('Tax', 'الضريبة'), v: tax }, { key: 'interest', t: L('Loan interest', 'فوائد القروض'), v: interest },
      { key: 'equipment', t: L('Equipment and buildings', 'المعدات والمباني'), v: equipment }, { key: 'loans', t: L('New loans received', 'قروض جديدة مستلمة'), v: loans },
      { key: 'repaid', t: L('Loan repayments', 'سداد القروض'), v: repaid }, { key: 'owner', t: L('Owner: money in, less withdrawals', 'المالك: إضافات ناقص مسحوبات'), v: owner }
    ];
    const start = net(p), change = net(i) - start, listed = rows.reduce((s, r) => s + r.v.reduce((a, b) => a + b, 0), 0);
    rows.push({ key: 'other', t: L('Other', 'أخرى'), v: even(change - listed) }); // items the owner rarely has, so that the months always reach the forecast
    const move = M12.map(m => rows.reduce((s, r) => s + r.v[m], 0)), end = []; let c = start; move.forEach(x => { c += x; end.push(c); });
    const low = Math.min.apply(null, end), lowAt = end.indexOf(low);
    return { year: res.years[i], sales: shape(sales), rows: rows.filter(r => r.v.some(x => Math.abs(x) > 0.5)), start, move, end, low, lowAt, short: end.filter(x => x < -0.5).length, at, ramp: rampOf(state, k), yearEnd: net(i) };
  }

  /** If cash runs out, the nearest later month to buy the equipment in that would avoid it (or null). */
  function betterBuy(state, res, k) {
    const now = build(state, res, k); if (now.low >= -0.5 || !now.rows.some(r => r.key === 'equipment')) return null;
    for (let m = now.at.buy + 1; m <= 12; m++) if (build(state, res, k, { buy: m }).low >= -0.5) return m;
    return null;
  }

  root.SVMonths = { NAMES, build, betterBuy, season, pick, weights };
})(typeof window !== 'undefined' ? window : globalThis);
