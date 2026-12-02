/* PDF report: builds a print-ready document in #report (A4 landscape) and opens the system print dialog,
   where "Save as PDF" produces the file. Also exposes the plain-language summary used on the Overview page. */
(function (root) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtN = v => { if (!isFinite(v)) return '–'; const r = Math.round(v); if (r === 0) return '–'; const s = Math.abs(r).toLocaleString('en-US'); return r < 0 ? '(' + s + ')' : s; };
  const pct = v => (isFinite(v) ? (v * 100).toFixed(1) + '%' : 'n/a');
  const fmtR = (v, f) => { if (!isFinite(v)) return 'n/a'; return f === 'pct' ? pct(v) : f === 'x' ? v.toFixed(2) + 'x' : f === 'days' ? String(Math.round(v)) : f === 'num1' ? v.toFixed(1) : f === 'num2' ? v.toFixed(2) : fmtN(v); };
  // Readable amounts ("6.80 bn") — scales by the model's units ("000's" = thousands, "m"/"million" = millions).
  let unitScale = 1000;
  function setUnits(u) { u = String(u || '').toLowerCase(); unitScale = /000/.test(u) ? 1000 : /\b(m|mn|mm|million|millions)\b/.test(u) ? 1e6 : /\b(bn|billion)\b/.test(u) ? 1e9 : 1; }
  const big = v => {
    if (!isFinite(v)) return 'n/a';
    const a = Math.abs(v) * unitScale, s = v < 0 ? '−' : '';
    if (a >= 1e9) return s + (a / 1e9).toFixed(a >= 1e10 ? 1 : 2) + ' bn';
    if (a >= 1e6) return s + (a / 1e6).toFixed(1) + ' m';
    if (a >= 1e3) return s + (a / 1e3).toFixed(1) + ' k';
    return s + Math.round(a).toLocaleString('en-US');
  };

  // Ratios worth explaining to a non-specialist reader.
  const KEY_RATIOS = [
    ['salesGrowth', 'Sales growth', 'How fast revenue grows year on year.'],
    ['gpm', 'Gross margin', 'Share of each sale left after the direct cost of the goods sold.'],
    ['ebitdaPct', 'EBITDA margin', 'Operating cash profit (before depreciation, interest and tax) per unit of sales.'],
    ['npatPct', 'Net margin', 'Profit after tax per unit of sales.'],
    ['roe', 'Return on equity', 'Profit after tax earned on the shareholders’ capital.'],
    ['current', 'Current ratio', 'Short-term assets ÷ short-term liabilities. Above 1.0 means short-term obligations are covered.'],
    ['quick', 'Quick ratio', 'Like the current ratio but excluding inventory — the most liquid cover.'],
    ['debtEquity', 'Debt / equity', 'Borrowings per unit of shareholders’ equity. Lower means less financial risk.'],
    ['netDebtEbitda', 'Net debt / EBITDA', 'Years of operating cash profit needed to repay net debt.'],
    ['icEbitda', 'Interest cover (EBITDA)', 'How many times operating cash profit covers interest expense.'],
    ['arDays', 'Receivable days', 'Average days customers take to pay.'],
    ['invDays', 'Inventory days', 'Days of cost of sales held as stock.'],
    ['apDays', 'Payable days', 'Average days taken to pay suppliers.'],
    ['copatCov', 'Debt service cover (COPAT)', 'Cash operating profit after tax ÷ interest and scheduled repayments.']
  ];
  const GLOSSARY = [
    ['A / E', 'Actual (historical) year / Estimated (projected) year.'],
    ['EBIT', 'Earnings before interest and tax — operating profit.'],
    ['EBITDA', 'EBIT plus depreciation and amortization — a proxy for operating cash profit.'],
    ['NPAUI', 'Net profit after unusual items — the bottom-line profit available to shareholders.'],
    ['NOPAT / COPAT', 'Net / cash operating profit after tax, as used in the bank cash-flow format.'],
    ['Working investment', 'Receivables + inventory + advances − payables − accruals: cash tied up in daily operations.'],
    ['New money need', 'Funding the plan requires beyond existing sources; shown as a balance-sheet plug.'],
    ['FCFF', 'Free cash flow to the firm: cash generated after tax and investment, before any financing.'],
    ['WACC', 'Weighted average cost of capital — the blended return required by lenders and shareholders, used as the discount rate.'],
    ['Terminal value', 'Value of all cash flows after the last forecast year.'],
    ['Enterprise value (EV)', 'Value of the operating business to all capital providers.'],
    ['Equity value', 'EV minus debt and other claims, plus cash: the value belonging to shareholders.']
  ];

  /** Plain-language summary paragraphs (HTML). */
  function story(state, res) {
    const V = res.V, H = res.H, N = res.N, P = res.P, d = res.dcf, y = res.years, cur = state.meta.currency || '';
    setUnits(state.meta.units);
    const s0 = V.sales[H - 1], s1 = V.sales[N - 1];
    const cagr = Math.pow(s1 / s0, 1 / P) - 1;
    const m0 = res.ratios.ebitdaPct[H - 1], m1 = res.ratios.ebitdaPct[N - 1];
    const peakGap = Math.max.apply(null, V.fundingGap.slice(H));
    const gapYear = y[H + V.fundingGap.slice(H).indexOf(peakGap)];
    const out = [];
    out.push('Revenue is projected to grow from <b>' + cur + ' ' + big(s0) + '</b> in ' + y[H - 1] + ' to <b>' + cur + ' ' + big(s1) + '</b> in ' + y[N - 1] +
      ', an average of <b>' + pct(cagr) + ' a year</b>. The EBITDA margin moves from ' + pct(m0) + ' to <b>' + pct(m1) + '</b>' +
      (isFinite(m0) && isFinite(m1) ? (m1 > m0 + 0.002 ? ' (improving)' : m1 < m0 - 0.002 ? ' (declining)' : ' (broadly stable)') : '') + '.');
    out.push(peakGap > 0.5
      ? 'The plan needs <b>additional funding</b>: the balance sheet shows a new money need peaking at <b>' + cur + ' ' + big(peakGap) + '</b> in ' + gapYear + '.'
      : 'The plan is <b>self-funding</b>: no new money is required, and surplus cash builds to ' + cur + ' ' + big(V.excessSec[N - 1] + V.cash[N - 1]) + ' by ' + y[N - 1] + '.');
    const fails = [];
    res.covenants.forEach(c => { for (let i = H; i < N; i++) if (c.results[i] === false) { fails.push(c.label); break; } });
    if (res.covenants.length) out.push(fails.length ? '<b>Covenant warning:</b> ' + esc(fails.join(', ')) + ' fail' + (fails.length === 1 ? 's' : '') + ' in at least one projected year.' : 'All ' + res.covenants.length + ' covenant tests pass in every projected year.');
    out.push('The DCF (WACC <b>' + pct(d.wacc) + '</b>, ' + (d.terminal === 'exit' ? 'exit at ' + d.exitMultiple.toFixed(1) + 'x EBITDA' : 'long-term growth ' + pct(d.g)) + ') values the business at an enterprise value of <b>' + cur + ' ' + big(d.ev) +
      '</b> and the equity at <b>' + cur + ' ' + big(d.bridge.equity) + '</b>' + (isFinite(d.perShare) ? ', or <b>' + cur + ' ' + d.perShare.toFixed(2) + ' per share</b>' : '') +
      (isFinite(d.upside) ? ' — ' + (d.upside >= 0 ? '<b>' + pct(d.upside) + ' above</b>' : '<b>' + pct(-d.upside) + ' below</b>') + ' the current price of ' + d.price.toFixed(2) + '.' : '.') +
      ' The terminal value accounts for ' + pct(d.tvShare) + ' of the enterprise value.');
    return out;
  }

  function issues(res) {
    const V = res.V, list = [];
    for (let i = 0; i < res.N; i++) if (Math.abs(V.check[i]) > 0.5) list.push('Balance sheet does not balance in ' + res.years[i]);
    for (let i = res.H; i < res.N; i++) if (Math.abs(res.cf.reconcile[i]) > 0.5) list.push('Cash flow does not reconcile in ' + res.years[i]);
    return list;
  }

  // ------------------------------------------------------------------ report document
  const DEFAULTS = { summary: true, assumptions: true, is: true, bs: true, cf: true, ratios: true, valuation: true, glossary: true, years: 'compact', preparedBy: '' };

  function build(state, res, o) {
    const SV = root.SV, V = res.V, H = res.H, N = res.N, d = res.dcf, cur = state.meta.currency || '', units = ((state.meta.currency || '') + ' ' + (state.meta.units || '')).trim();
    const idx = o.years === 'all' || H + res.P <= 13 ? range(0, N) : range(Math.max(0, H - 2), N);
    const yl = i => res.years[i] + (i < H ? 'A' : 'E');
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const company = state.meta.company || 'Company';
    const head = (first) => '<thead><tr><th>' + esc(first) + '</th>' + idx.map(i => '<th class="' + (i < H ? 'a' : '') + '">' + yl(i) + '</th>').join('') + '</tr></thead>';
    const tr = (label, vals, cls, f) => '<tr class="' + (cls || '') + '"><td>' + esc(label) + '</td>' + idx.map(i => { const v = vals[i]; return '<td class="' + (i < H ? 'a' : '') + (isFinite(v) && Math.round(v) < 0 && !f ? ' neg' : '') + '">' + (f ? f(v) : fmtN(v)) + '</td>'; }).join('') + '</tr>';
    const nonZero = vals => idx.some(i => isFinite(vals[i]) && Math.abs(vals[i]) > 0.5);
    const pageHead = (title, sub) => '<header class="r-h"><div><div class="r-co">' + esc(company) + '</div><h2>' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div><div class="r-units">' + esc(units) + '</div></header>';
    const pages = [];

    if (o.summary) {
      const tiles = [
        ['Value per share', isFinite(d.perShare) ? cur + ' ' + d.perShare.toFixed(2) : 'n/a', isFinite(d.upside) ? (d.upside >= 0 ? '+' : '') + pct(d.upside) + ' vs price ' + d.price.toFixed(2) : ''],
        ['Equity value', fmtN(d.bridge.equity), units],
        ['Enterprise value', fmtN(d.ev), 'WACC ' + pct(d.wacc)],
        ['Revenue ' + res.years[N - 1], fmtN(V.sales[N - 1]), 'CAGR ' + pct(Math.pow(V.sales[N - 1] / V.sales[H - 1], 1 / res.P) - 1)],
        ['EBITDA margin ' + res.years[N - 1], pct(res.ratios.ebitdaPct[N - 1]), 'last actual ' + pct(res.ratios.ebitdaPct[H - 1])],
        ['Peak new money need', fmtN(Math.max.apply(null, V.fundingGap.slice(H))), 'funding beyond existing sources']
      ];
      const probs = issues(res);
      pages.push('<section class="r-page r-cover">' +
        '<div class="r-title"><div class="r-kicker">Financial model &amp; valuation report</div><h1>' + esc(company) + '</h1>' +
        '<p class="r-meta">Prepared ' + esc(today) + (o.preparedBy ? ' by ' + esc(o.preparedBy) : '') + ' · Historical ' + res.years[0] + '–' + res.years[H - 1] + ' · Forecast ' + res.years[H] + '–' + res.years[N - 1] + ' · Amounts in ' + esc(units) + '</p></div>' +
        '<div class="r-tiles">' + tiles.map(t => '<div class="r-tile"><div class="k">' + esc(t[0]) + '</div><div class="v">' + t[1] + '</div><div class="s">' + esc(t[2]) + '</div></div>').join('') + '</div>' +
        '<h3>Summary</h3>' + story(state, res).map(p => '<p class="r-story">' + p + '</p>').join('') +
        '<div class="r-checks ' + (probs.length ? 'bad' : 'ok') + '">' + (probs.length ? '⚠ Model checks: ' + esc(probs.join('; ')) : '✓ Model checks passed: the balance sheet balances in every year and the projected cash flow reconciles to the change in cash.') + '</div>' +
        '<h3>Key figures</h3><table class="r-tbl r-small">' + head(units) + '<tbody>' +
        tr('Net sales', V.sales) + tr('Sales growth', res.ratios.salesGrowth, '', pct) + tr('EBITDA margin', res.ratios.ebitdaPct, '', pct) + tr('Net profit (NPAUI)', V.npaui, 'b') +
        tr('Net debt / EBITDA (negative = net cash)', res.ratios.netDebtEbitda, '', v => fmtR(v, 'x')) + tr('New money need', V.fundingGap) + '</tbody></table>' +
        '</section>');
      pages.push('<section class="r-page">' + pageHead('Performance at a glance', 'Lighter bars are actual years; the rest are forecasts.') +
        '<div class="r-chart-title">Net sales, EBITDA and net profit (NPAUI)</div><div class="chart r-chart" id="rcRev"></div>' +
        '<div class="r-chart-title">Free cash flow to firm — cash generated after tax and investment, before financing</div><div class="chart r-chart" id="rcFcff"></div></section>');
    }

    if (o.assumptions) {
      const rows = res.lines.filter(l => l.kind === 'in' && l.methods).map(l => {
        const a = state.assume[l.key] || {}, m = a.method || l.def;
        if (m === 'flat') return null;
        const vals = (a.values || []).slice(0, res.P).map(Number);
        if (!vals.some(v => isFinite(v) && v !== 0)) return null;
        const unit = SV.PCT_METHODS[m] ? '%' : m.indexOf('days') === 0 ? ' d' : '';
        return '<tr><td>' + esc(l.label) + '</td><td class="m">' + esc(SV.METHODS[m]) + '</td>' + range(0, res.P).map(k => '<td>' + (isFinite(vals[k]) && String(a.values[k]) !== '' ? (unit ? (+vals[k]).toLocaleString('en-US', { maximumFractionDigits: 2 }) + unit : fmtN(vals[k])) : '–') + '</td>').join('') + '</tr>';
      }).filter(Boolean).join('');
      const v = state.valuation;
      pages.push('<section class="r-page">' + pageHead('Key forecast assumptions', 'Drivers entered for each forecast year. Lines held at their last actual value are not listed.') +
        '<table class="r-tbl r-small"><thead><tr><th>Line item</th><th>Method</th>' + range(H, N).map(i => '<th>' + yl(i) + '</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table>' +
        '<p class="r-note">Valuation inputs: risk-free ' + v.rf + '%, beta ' + v.beta + ', equity risk premium ' + v.erp + '%' + (+v.crp ? ', country premium ' + v.crp + '%' : '') + (+v.sizePrem ? ', specific premium ' + v.sizePrem + '%' : '') +
        ', pre-tax cost of debt ' + v.costDebt + '%, tax ' + v.taxRate + '%, target debt/capital ' + v.debtWeight + '%.</p></section>');
    }

    const stmtTable = (secs) => secs.map(sec => {
      const lines = res.lines.filter(l => l.st === sec && !l.check && (l.total || l.grand || l.sub || nonZero(V[l.key])));
      if (!lines.length) return '';
      return '<tr class="sec"><td colspan="' + (idx.length + 1) + '">' + esc(SV.SECTIONS[sec]) + '</td></tr>' +
        lines.map(l => tr(l.label, V[l.key], l.grand ? 'g' : l.total ? 't' : l.sub ? 'b' : '', l.raw ? (x => (isFinite(x) ? (+x).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '')) : null)).join('');
    }).join('');
    if (o.is) pages.push('<section class="r-page">' + pageHead('Income statement', 'Expenses are shown in brackets. Empty lines are omitted.') + '<table class="r-tbl">' + head('') + '<tbody>' + stmtTable(['is', 'memo']) + '</tbody></table></section>');
    if (o.bs) pages.push('<section class="r-page">' + pageHead('Balance sheet', 'Year-end balances. In forecast years, any shortfall appears as “new money need” and any surplus as excess marketable securities.') +
      '<table class="r-tbl">' + head('') + '<tbody>' + stmtTable(['ca', 'fa', 'nca', 'cl', 'ncl', 'grey', 'eq']) + tr('Balance check (should be –)', V.check, 'chk') + '</tbody></table></section>');
    if (o.cf) {
      const c = res.cf, F = fn => range(0, N).map(fn);
      const rows = [
        ['NPAUI (net profit)', c.npaui], ['Non-cash and non-operating items', F(i => c.nopat[i] - c.npaui[i])], ['NOPAT', c.nopat, 'b'],
        ['+ Depreciation & amortization', F(i => c.addDep[i] + c.addAmort[i])], ['COPAT — cash operating profit after tax', c.copat, 't'],
        ['Change in working investment', c.netChgWI], ['Other operating items', F(i => c.cashAfterOps[i] - c.copat[i] - c.netChgWI[i])],
        ['Cash after current operations', c.cashAfterOps, 't'], ['Interest paid in cash', F(i => c.interestPaid[i] + c.chgIntPayable[i] + (c.pikAdded[i] || 0))],
        ['Scheduled debt & lease repayments', F(i => c.cpExisting[i] + c.cpNew[i] + c.cpLeasePaid[i])], ['Preferred dividends', c.prefDivPaid],
        ['Cash before long-term uses', c.cashBeforeLT, 't'], ['Net capital expenditure', c.netPlantExp], ['Other investing items', F(i => c.cashBeforeFin[i] - c.cashBeforeLT[i] - c.netPlantExp[i])],
        ['Cash before financing', c.cashBeforeFin, 't'], ['New borrowing (net)', F(i => c.chgSTD[i] + c.chgLTD[i] + c.chgLease[i])], ['New money need (change)', c.chgGap],
        ['Equity & other financing', F(i => c.chgMinority[i] + c.provisionCash[i] + c.chgOtherGrey[i] + c.chgNetWorth[i])], ['Common dividends paid', c.commonDivPaid],
        ['Net cash flow', c.netCashFlow, 'g'], ['Change in cash on the balance sheet', c.chgCash], ['Reconciliation (should be –)', c.reconcile, 'chk']
      ];
      pages.push('<section class="r-page">' + pageHead('Cash flow', 'Bank cash-flow format: from profit to cash generated by operations, then debt service, investment and financing. The first year shown has no prior year to compare against.') +
        '<table class="r-tbl">' + head('') + '<tbody>' + rows.map(r => tr(r[0], r[1], r[2])).join('') + '</tbody></table></section>');
    }
    if (o.ratios) {
      const kr = KEY_RATIOS.map(r => { const m = SV.RATIO_INDEX[r[0]]; return '<tr><td>' + esc(r[1]) + '<div class="r-expl">' + esc(r[2]) + '</div></td>' + idx.map(i => '<td class="' + (i < H ? 'a' : '') + '">' + fmtR(res.ratios[r[0]][i], m.fmt) + '</td>').join('') + '</tr>'; }).join('');
      const cov = res.covenants.length ? '<h3>Covenant tests</h3><table class="r-tbl r-small">' + head('Test') + '<tbody>' + res.covenants.map(c => '<tr><td>' + esc(c.label) + ' ' + (c.op === '<=' ? '≤' : '≥') + ' ' + fmtR(c.threshold, c.fmt) + '</td>' +
        idx.map(i => '<td class="' + (i < H ? 'a' : '') + '">' + (c.results[i] === null ? '–' : '<span class="' + (c.results[i] ? 'pass' : 'fail') + '">' + (c.results[i] ? '✓ Pass' : '✕ Fail') + '</span>') + '</td>').join('') + '</tr>').join('') + '</tbody></table>' : '';
      pages.push('<section class="r-page">' + pageHead('Key ratios', 'What each ratio means is explained under its name.') + '<table class="r-tbl r-ratios">' + head('Ratio') + '<tbody>' + kr + '</tbody></table>' + cov + '</section>');
    }
    if (o.valuation) {
      const r = d.rows, ks = r.year.map((_, k) => k), w = d.waccBuild, b = d.bridge;
      const vrow = (label, a, cls, f) => '<tr class="' + (cls || '') + '"><td>' + label + '</td>' + ks.map(k => '<td class="' + (isFinite(a[k]) && Math.round(a[k]) < 0 && !f ? 'neg' : '') + '">' + (f ? f(a[k]) : fmtN(a[k])) + '</td>').join('') + '</tr>';
      const sens = SV.dcfSensitivity(state, res, [-2, -1, 0, 1, 2], d.terminal === 'exit' ? [-2, -1, 0, 1, 2] : [-1, -0.5, 0, 0.5, 1]);
      const kv = rows => '<table class="r-kv">' + rows.map(x => '<tr class="' + (x[2] || '') + '"><td>' + x[0] + '</td><td>' + x[1] + '</td></tr>').join('') + '</table>';
      pages.push('<section class="r-page">' + pageHead('Valuation — discounted cash flow', 'Cash flows to all capital providers are discounted at the WACC to the end of ' + d.valuationYear + (d.midYear ? ' (mid-year convention)' : '') + '.') +
        '<table class="r-tbl r-small"><thead><tr><th>' + esc(units) + '</th>' + r.year.map(y => '<th>' + y + 'E</th>').join('') + '</tr></thead><tbody>' +
        vrow('EBIT (operating profit)', r.ebit) + vrow('− Tax on EBIT', r.taxOnEbit) + vrow('+ Depreciation & amortization', r.da) + vrow('+ Net capital expenditure', r.capex) + vrow('+ Change in working capital', r.chgWC) +
        vrow('Free cash flow to firm', r.fcff, 't') + vrow('Discount factor', r.factor, '', x => x.toFixed(3)) + vrow('Present value', r.pv, 'b') + '</tbody></table>' +
        '<div class="r-three"><div><h3>Discount rate (WACC)</h3>' + kv([['Cost of equity', pct(w.ke)], ['After-tax cost of debt', pct(w.kdAfterTax)], ['Debt / equity weights', pct(w.wd) + ' / ' + pct(w.we)], ['WACC', pct(d.wacc), 't'],
          [d.terminal === 'exit' ? 'Exit multiple' : 'Long-term growth', d.terminal === 'exit' ? d.exitMultiple.toFixed(1) + 'x' : pct(d.g)], [d.terminal === 'exit' ? 'Implied growth' : 'Implied exit multiple', d.terminal === 'exit' ? pct(d.impliedGrowth) : fmtR(d.impliedMultiple, 'x')]]) + '</div>' +
        '<div><h3>From enterprise to equity value</h3>' + kv([['PV of forecast cash flows', fmtN(d.sumPV)], ['PV of terminal value', fmtN(d.pvTV)], ['Enterprise value', fmtN(d.ev), 't'], ['− Debt', fmtN(-b.debt)], ['+ Cash & securities', fmtN(b.cash)],
          ['− Minority interest & preferred', fmtN(-b.minority - b.pref)], ['+ Investments', fmtN(b.invest)], ['Equity value', fmtN(b.equity), 't'], ['Value per share', isFinite(d.perShare) ? cur + ' ' + d.perShare.toFixed(2) : 'n/a', 't'],
          ['Current share price', isFinite(d.price) ? d.price.toFixed(2) : 'n/a'], ['Upside / (downside)', pct(d.upside)]]) + '</div>' +
        '<div><h3>Value per share sensitivity</h3><table class="r-tbl r-sens"><thead><tr><th>WACC</th>' + sens.term.map(t => '<th>' + (sens.exit ? t.toFixed(1) + 'x' : pct(t)) + '</th>').join('') + '</tr></thead><tbody>' +
          sens.grid.map((rw, a) => '<tr><td>' + pct(sens.wacc[a]) + '</td>' + rw.map((x, c) => '<td class="' + (a === 2 && c === 2 ? 'ctr' : '') + '">' + (isFinite(x) ? x.toFixed(2) : 'n/a') + '</td>').join('') + '</tr>').join('') +
          '</tbody></table><p class="r-note">Rows: WACC. Columns: ' + (sens.exit ? 'exit EV/EBITDA multiple' : 'long-term growth rate') + '. The boxed cell is the base case.</p></div></div></section>');
    }
    if (o.glossary) {
      pages.push('<section class="r-page">' + pageHead('Glossary &amp; method notes') + '<table class="r-kv r-gloss">' + GLOSSARY.map(g => '<tr><td>' + esc(g[0]) + '</td><td>' + esc(g[1]) + '</td></tr>').join('') + '</table>' +
        '<h3>How the forecast works</h3><ul class="r-notes">' +
        '<li>Each line is projected with its own driver (growth, % of sales, days of sales or cost of sales, % of gross plant, tax rate, payout ratio…).</li>' +
        '<li>Depreciation = rate × (prior gross plant + net additions). Tax is charged on profit before tax excluding non-deductible provisions.</li>' +
        '<li>Existing debt runs off by its scheduled current portions; interest = (current + long-term + ½ prior current portion) × rate. New loans and the revolver follow the financing schedule.</li>' +
        '<li>The balance sheet is balanced each year by a “new money need” liability (shortfall) or excess marketable securities (surplus).</li>' +
        '<li>FCFF excludes interest and all financing flows. Equity value deducts debt, minority interest and preferred stock at the valuation date and adds cash and securities.</li>' +
        '<li>This report was generated from the model inputs; it is an analytical projection, not a guarantee of future results.</li></ul></section>');
    }
    return pages.join('');
  }
  function range(a, b) { const r = []; for (let i = a; i < b; i++) r.push(i); return r; }

  function renderCharts(state, res) {
    const C = root.BudgetCharts, V = res.V, all = range(0, res.N);
    const light = { s1: '#2a78d6', s2: '#eb6834', s3: '#1baf7a', neg: '#e34948' };
    const ebitda = all.map(i => V.ebit[i] - V.depCogs[i] - V.depOpex[i] - V.goodwillImp[i] - V.otherAmort[i]);
    const rev = document.getElementById('rcRev');
    if (rev) {
      C.groupedBars(rev, all.map(i => String(res.years[i])), [
        { name: 'Net sales', values: all.map(i => V.sales[i]), color: light.s1 },
        { name: 'EBITDA', values: ebitda, color: light.s2 },
        { name: 'NPAUI', values: all.map(i => V.npaui[i]), color: light.s3 }], fmtN, res.H);
      rev.insertAdjacentHTML('beforeend', '<div class="r-legend"><span><i style="background:' + light.s1 + '"></i>Net sales</span><span><i style="background:' + light.s2 + '"></i>EBITDA</span><span><i style="background:' + light.s3 + '"></i>NPAUI</span></div>');
    }
    const f = document.getElementById('rcFcff');
    if (f) C.divergingBars(f, res.dcf.rows.year.map(String), res.dcf.rows.fcff, fmtN, { pos: light.s1, neg: light.neg });
  }

  /** Build the report and open the print dialog ("Save as PDF"). */
  function open(state, res, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const host = document.getElementById('report');
    const company = state.meta.company || 'Company';
    host.innerHTML = '<style>@page { size: A4 landscape; margin: 12mm 12mm 14mm; @bottom-left { content: "' + company.replace(/["\\]/g, '') + ' · Financial model & valuation report"; font: 8pt "Segoe UI", sans-serif; color: #85837d; } @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt "Segoe UI", sans-serif; color: #85837d; } }</style>' + build(state, res, o);
    host.classList.add('ready');
    renderCharts(state, res);
    const title = document.title;
    document.title = company + ' - Financial model report';
    if (o.noPrint) return; // used for automated PDF rendering (index.html#report)
    const done = () => { document.title = title; host.classList.remove('ready'); host.innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  }

  root.SVReport = { story, issues, open, DEFAULTS, KEY_RATIOS, GLOSSARY };
})(typeof self !== 'undefined' ? self : this);
