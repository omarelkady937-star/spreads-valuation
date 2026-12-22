/* PDF report: builds a print-ready document in #report (A4 landscape) and opens the system print dialog,
   where "Save as PDF" produces the file. Also exposes the plain-language summary used on the Overview page. */
(function (root) {
  'use strict';
  // English / Arabic: L(en, ar) picks the sentence for the chosen language (js/i18n.js)
  const L = (en, ar) => (root.SVI18n ? root.SVI18n.L(en, ar) : en);
  const tt = s => (root.SVI18n ? root.SVI18n.t(s) : s);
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
    if (a >= 1e9) return s + (a / 1e9).toFixed(a >= 1e10 ? 1 : 2) + L(' bn', ' مليار');
    if (a >= 1e6) return s + (a / 1e6).toFixed(1) + L(' m', ' مليون');
    if (a >= 1e3) return s + (a / 1e3).toFixed(1) + L(' k', ' ألف');
    return s + Math.round(a).toLocaleString('en-US');
  };

  // Ratios worth explaining to a non-specialist reader.
  const KEY_RATIOS = [
    ['salesGrowth', 'Revenue growth', 'How fast revenue grows year on year.'],
    ['gpm', 'Gross margin', 'Share of revenue left after the direct cost of sales.'],
    ['ebitdaPct', 'EBITDA margin', 'Operating cash profit (before depreciation, interest and tax) per unit of revenue.'],
    ['npatPct', 'Net margin', 'Profit after tax per unit of revenue.'],
    ['roe', 'Return on equity', 'Profit after tax earned on the shareholders’ capital.'],
    ['current', 'Current ratio', 'Short-term assets ÷ short-term liabilities. Above 1.0 means short-term obligations are covered.'],
    ['quick', 'Quick ratio', 'Like the current ratio but excluding inventory — the most liquid cover.'],
    ['debtEquity', 'Debt / equity', 'Borrowings per unit of shareholders’ equity. Lower means less financial risk.'],
    ['netDebtEbitda', 'Net debt / EBITDA', 'Years of operating cash profit needed to repay net debt.'],
    ['icEbitda', 'Interest cover (EBITDA)', 'How many times operating cash profit covers interest expense.'],
    ['arDays', 'Receivable days', 'Average days customers take to pay.'],
    ['invDays', 'Inventory days', 'Days of cost of sales held as stock.'],
    ['apDays', 'Payable days', 'Average days taken to pay suppliers.'],
    ['ccc', 'Cash conversion cycle', 'Receivable days + inventory days − payable days: how long cash is tied up in operations.'],
    ['roce', 'Return on capital employed', 'Operating profit earned on equity plus borrowings.']
  ];
  const GLOSSARY = [
    ['A / E', 'Actual (historical) year / Estimated (projected) year.'],
    ['EBIT', 'Earnings before interest and tax — operating profit.'],
    ['EBITDA', 'EBIT plus depreciation and amortization — a proxy for operating cash profit.'],
    ['Net profit', 'Profit after tax — the bottom line available to shareholders.'],
    ['Working capital', 'Receivables + inventory + advances − payables − accruals: cash tied up in daily operations.'],
    ['Free cash flow', 'Cash from operations less investment in PP&E and intangibles.'],
    ['Financing needed', 'A cash shortfall the plan must still fund (with a loan, credit line or equity); shown as a balance-sheet liability.'],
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
    const amt = v => '<b>' + cur + ' ' + big(v) + '</b>';
    const trend = isFinite(m0) && isFinite(m1) ? (m1 > m0 + 0.002 ? L(' (improving)', ' (في تحسن)') : m1 < m0 - 0.002 ? L(' (declining)', ' (في تراجع)') : L(' (broadly stable)', ' (مستقر تقريبًا)')) : '';
    out.push(L('Revenue is projected to grow from ' + amt(s0) + ' in ' + y[H - 1] + ' to ' + amt(s1) + ' in ' + y[N - 1] +
      ', an average of <b>' + pct(cagr) + ' a year</b>. The EBITDA margin moves from ' + pct(m0) + ' to <b>' + pct(m1) + '</b>' + trend + '.',
      'من المتوقع أن تنمو الإيرادات من ' + amt(s0) + ' في ' + y[H - 1] + ' إلى ' + amt(s1) + ' في ' + y[N - 1] +
      '، بمتوسط <b>' + pct(cagr) + ' سنويًا</b>. ويتحرك هامش EBITDA من ' + pct(m0) + ' إلى <b>' + pct(m1) + '</b>' + trend + '.'));
    out.push(peakGap > 0.5
      ? L('The plan needs <b>additional funding</b>: the cash shortfall peaks at ' + amt(peakGap) + ' in ' + gapYear + '.',
        'تحتاج الخطة إلى <b>تمويل إضافي</b>: يبلغ العجز النقدي ذروته عند ' + amt(peakGap) + ' في ' + gapYear + '.')
      : L('The plan is <b>self-funding</b>: no extra financing is required, and surplus cash builds to ' + cur + ' ' + big(V.excessSec[N - 1] + V.cash[N - 1]) + ' by ' + y[N - 1] + '.',
        'الخطة <b>ممولة ذاتيًا</b>: لا حاجة إلى تمويل إضافي، ويتراكم فائض النقد ليصل إلى ' + cur + ' ' + big(V.excessSec[N - 1] + V.cash[N - 1]) + ' بحلول ' + y[N - 1] + '.'));
    const fails = [];
    res.covenants.forEach(c => { for (let i = H; i < N; i++) if (c.results[i] === false) { fails.push(tt(c.label)); break; } });
    if (res.covenants.length) out.push(fails.length
      ? L('<b>Loan covenant warning:</b> ' + esc(fails.join(', ')) + ' fail' + (fails.length === 1 ? 's' : '') + ' in at least one forecast year.',
        '<b>تحذير من شروط القروض:</b> لا يتحقق ' + esc(fails.join('، ')) + ' في سنة متوقعة واحدة على الأقل.')
      : L('All ' + res.covenants.length + ' loan covenant tests pass in every forecast year.', 'تتحقق جميع اختبارات شروط القروض (' + res.covenants.length + ') في كل سنة متوقعة.'));
    const term = d.terminal === 'exit' ? L('exit at ' + d.exitMultiple.toFixed(1) + 'x EBITDA', 'مضاعف خروج ' + d.exitMultiple.toFixed(1) + 'x EBITDA') : L('long-term growth ' + pct(d.g), 'نمو طويل الأجل ' + pct(d.g));
    out.push(L('The DCF (WACC <b>' + pct(d.wacc) + '</b>, ' + term + ') values the business at an enterprise value of ' + amt(d.ev) +
      ' and the equity at ' + amt(d.bridge.equity) + (isFinite(d.perShare) ? ', or <b>' + cur + ' ' + d.perShare.toFixed(2) + ' per share</b>' : '') +
      (isFinite(d.upside) ? ' — ' + (d.upside >= 0 ? '<b>' + pct(d.upside) + ' above</b>' : '<b>' + pct(-d.upside) + ' below</b>') + ' the current price of ' + d.price.toFixed(2) + '.' : '.') +
      ' The terminal value accounts for ' + pct(d.tvShare) + ' of the enterprise value.',
      'يقدّر نموذج التدفقات النقدية المخصومة (WACC <b>' + pct(d.wacc) + '</b>، ' + term + ') قيمة المنشأة بمبلغ ' + amt(d.ev) +
      ' وقيمة حقوق الملكية بمبلغ ' + amt(d.bridge.equity) + (isFinite(d.perShare) ? '، أي <b>' + cur + ' ' + d.perShare.toFixed(2) + ' للسهم</b>' : '') +
      (isFinite(d.upside) ? ' — ' + (d.upside >= 0 ? '<b>أعلى بنسبة ' + pct(d.upside) + '</b>' : '<b>أقل بنسبة ' + pct(-d.upside) + '</b>') + ' من السعر الحالي البالغ ' + d.price.toFixed(2) + '.' : '.') +
      ' وتمثل القيمة النهائية ' + pct(d.tvShare) + ' من قيمة المنشأة.'));
    return out;
  }

  function issues(res) {
    const V = res.V, list = [];
    for (let i = 0; i < res.N; i++) if (Math.abs(V.check[i]) > 0.5) list.push(L('Balance sheet does not balance in ', 'الميزانية غير متوازنة في ') + res.years[i]);
    for (let i = res.H; i < res.N; i++) if (Math.abs(res.cf.reconcile[i]) > 0.5) list.push(L('Cash flow does not reconcile in ', 'التدفق النقدي غير مطابق في ') + res.years[i]);
    return list;
  }

  // ------------------------------------------------------------------ report document
  const DEFAULTS = { summary: true, assumptions: true, is: true, bs: true, cf: true, ratios: true, valuation: true, risks: true, glossary: true, years: 'compact', preparedBy: '' };

  function build(state, res, o) {
    const SV = root.SV, V = res.V, H = res.H, N = res.N, d = res.dcf, cur = state.meta.currency || '', units = ((state.meta.currency || '') + ' ' + (state.meta.units || '')).trim();
    const idx = o.years === 'all' || H + res.P <= 13 ? range(0, N) : range(Math.max(0, H - 2), N);
    const yl = i => res.years[i] + (i < H ? 'A' : 'E');
    const today = new Date().toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'long', year: 'numeric' });
    const company = state.meta.company || 'Company';
    const head = (first) => '<thead><tr><th>' + esc(first) + '</th>' + idx.map(i => '<th class="' + (i < H ? 'a' : '') + '">' + yl(i) + '</th>').join('') + '</tr></thead>';
    const tr = (label, vals, cls, f) => '<tr class="' + (cls || '') + '"><td>' + esc(label) + '</td>' + idx.map(i => { const v = vals[i]; return '<td class="' + (i < H ? 'a' : '') + (isFinite(v) && Math.round(v) < 0 && !f ? ' neg' : '') + '">' + (f ? f(v) : fmtN(v)) + '</td>'; }).join('') + '</tr>';
    const nonZero = vals => idx.some(i => isFinite(vals[i]) && Math.abs(vals[i]) > 0.5);
    const pageHead = (title, sub) => '<header class="r-h"><div><div class="r-co">' + esc(company) + '</div><h2>' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div><div class="r-units">' + esc(units) + '</div></header>';
    const pages = [];

    if (o.summary) {
      const tiles = [
        d.simple ? [L('Business value (equity)', 'قيمة الشركة (حقوق الملكية)'), fmtN(d.bridge.equity), units] : ['Value per share', isFinite(d.perShare) ? cur + ' ' + d.perShare.toFixed(2) : 'n/a', isFinite(d.upside) ? (d.upside >= 0 ? '+' : '') + pct(d.upside) + ' vs price ' + d.price.toFixed(2) : ''],
        d.simple ? [L('Net debt / (cash)', 'صافي الدين / (النقدية)'), fmtN(d.bridge.debt - d.bridge.cash), units] : ['Equity value', fmtN(d.bridge.equity), units],
        ['Enterprise value', fmtN(d.ev), (d.simple ? L('required return ', 'العائد المطلوب ') : 'WACC ') + pct(d.wacc)],
        ['Revenue ' + res.years[N - 1], fmtN(V.sales[N - 1]), 'CAGR ' + pct(Math.pow(V.sales[N - 1] / V.sales[H - 1], 1 / res.P) - 1)],
        ['EBITDA margin ' + res.years[N - 1], pct(res.ratios.ebitdaPct[N - 1]), 'last actual ' + pct(res.ratios.ebitdaPct[H - 1])],
        ['Peak financing needed', fmtN(Math.max.apply(null, V.fundingGap.slice(H))), 'cash shortfall to fund']
      ];
      const probs = issues(res);
      pages.push('<section class="r-page r-cover">' +
        '<div class="r-title"><div class="r-kicker">Financial model &amp; valuation report</div><h1>' + esc(company) + '</h1>' +
        '<p class="r-meta">' + L('Prepared ' + esc(today) + (o.preparedBy ? ' by ' + esc(o.preparedBy) : '') + ' · Actual ' + res.years[0] + '–' + res.years[H - 1] + ' · Forecast ' + res.years[H] + '–' + res.years[N - 1] + ' · Amounts in ' + esc(units),
          'أُعدّ في ' + esc(today) + (o.preparedBy ? ' بواسطة ' + esc(o.preparedBy) : '') + ' · فعلي ' + res.years[0] + '–' + res.years[H - 1] + ' · متوقع ' + res.years[H] + '–' + res.years[N - 1] + ' · المبالغ بـ' + esc(units)) + '</p></div>' +
        '<div class="r-tiles">' + tiles.map(t => '<div class="r-tile"><div class="k">' + esc(t[0]) + '</div><div class="v">' + t[1] + '</div><div class="s">' + esc(t[2]) + '</div></div>').join('') + '</div>' +
        '<h3>Summary</h3>' + story(state, res).map(p => '<p class="r-story">' + p + '</p>').join('') +
        '<div class="r-checks ' + (probs.length ? 'bad' : 'ok') + '">' + (probs.length ? L('⚠ Model checks: ', '⚠ فحوص النموذج: ') + esc(probs.join(L('; ', '؛ '))) : L('✓ Model checks passed: the balance sheet balances in every year and the projected cash flow reconciles to the change in cash.', '✓ اجتازت فحوص النموذج: الميزانية متوازنة في كل سنة والتدفق النقدي المتوقع يطابق التغير في النقدية.')) + '</div>' +
        '<h3>Key figures</h3><table class="r-tbl r-small">' + head(units) + '<tbody>' +
        tr('Revenue', V.sales) + tr('Revenue growth', res.ratios.salesGrowth, '', pct) + tr('EBITDA margin', res.ratios.ebitdaPct, '', pct) + tr('Net profit', V.npaui, 'b') +
        tr('Net debt / EBITDA (negative = net cash)', res.ratios.netDebtEbitda, '', v => fmtR(v, 'x')) + tr('Free cash flow', res.cf.fcf) + tr('Financing needed', V.fundingGap) + '</tbody></table>' +
        '</section>');
      pages.push('<section class="r-page">' + pageHead('Performance at a glance', 'Lighter bars are actual years; the rest are forecasts.') +
        '<div class="r-chart-title">Revenue, EBITDA and net profit</div><div class="chart r-chart" id="rcRev"></div>' +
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
        '<p class="r-note">' + L('Valuation inputs: risk-free ' + v.rf + '%, beta ' + v.beta + ', equity risk premium ' + v.erp + '%' + (+v.crp ? ', country premium ' + v.crp + '%' : '') + (+v.sizePrem ? ', specific premium ' + v.sizePrem + '%' : '') +
        ', pre-tax cost of debt ' + v.costDebt + '%, tax ' + v.taxRate + '%, target debt/capital ' + v.debtWeight + '%.',
        'مدخلات التقييم: العائد الخالي من المخاطر ' + v.rf + '%، بيتا ' + v.beta + '، علاوة مخاطر حقوق الملكية ' + v.erp + '%' + (+v.crp ? '، علاوة مخاطر الدولة ' + v.crp + '%' : '') + (+v.sizePrem ? '، علاوة مخاطر خاصة ' + v.sizePrem + '%' : '') +
        '، تكلفة الدين قبل الضريبة ' + v.costDebt + '%، الضريبة ' + v.taxRate + '%، نسبة الدين المستهدفة إلى رأس المال ' + v.debtWeight + '%.') + '</p></section>');
    }

    const stmtTable = (secs) => secs.map(sec => {
      const lines = res.lines.filter(l => l.st === sec && !l.check && (l.total || l.grand || l.sub || nonZero(V[l.key])));
      if (!lines.length) return '';
      return '<tr class="sec"><td colspan="' + (idx.length + 1) + '">' + esc(SV.SECTIONS[sec]) + '</td></tr>' +
        lines.map(l => tr(l.label, V[l.key], l.grand ? 'g' : l.total ? 't' : l.sub ? 'b' : '', l.raw ? (x => (isFinite(x) ? (+x).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '')) : null)).join('');
    }).join('');
    if (o.is) pages.push('<section class="r-page">' + pageHead('Income statement', 'Expenses are shown in brackets. Empty lines are omitted.') + '<table class="r-tbl">' + head('') + '<tbody>' + stmtTable(['is', 'memo']) + '</tbody></table></section>');
    if (o.bs) pages.push('<section class="r-page">' + pageHead('Balance sheet', 'Year-end balances. In forecast years, any cash shortfall appears as “financing needed” and any surplus as “surplus cash invested”.') +
      '<table class="r-tbl">' + head('') + '<tbody>' + stmtTable(['ca', 'fa', 'nca', 'cl', 'ncl', 'eq']) + tr('Balance check (should be –)', V.check, 'chk') + '</tbody></table></section>');
    if (o.cf) {
      const c = res.cf, SECN = { op: 'Operating activities', inv: 'Investing activities', fin: 'Financing activities' };
      let last = null, body = '';
      SV.CF_ROWS.forEach(r => {
        if (r[3] && r[3] !== last) body += '<tr class="sec"><td colspan="' + (idx.length + 1) + '">' + SECN[r[3]] + '</td></tr>';
        last = r[3] || last;
        if (!r[2] && !nonZero(c[r[0]])) return;
        body += tr(r[1], c[r[0]], r[2] === 'grand' ? 'g' : r[2] === 'total' ? 't' : r[2] === 'check' ? 'chk' : r[2] ? 'b' : '');
      });
      pages.push('<section class="r-page">' + pageHead('Cash flow statement', 'Indirect method: net profit adjusted for non-cash items and working capital, then investing and financing activities. The first year shown has no prior year to compare against.') +
        '<table class="r-tbl">' + head('') + '<tbody>' + body + '</tbody></table></section>');
    }
    if (o.ratios) {
      const kr = KEY_RATIOS.map(r => { const m = SV.RATIO_INDEX[r[0]]; return '<tr><td>' + esc(r[1]) + '<div class="r-expl">' + esc(r[2]) + '</div></td>' + idx.map(i => '<td class="' + (i < H ? 'a' : '') + '">' + fmtR(res.ratios[r[0]][i], m.fmt) + '</td>').join('') + '</tr>'; }).join('');
      const cov = res.covenants.length ? '<h3>Loan covenant tests</h3><table class="r-tbl r-small">' + head('Test') + '<tbody>' + res.covenants.map(c => '<tr><td>' + esc(c.label) + ' ' + (c.op === '<=' ? '≤' : '≥') + ' ' + fmtR(c.threshold, c.fmt) + '</td>' +
        idx.map(i => '<td class="' + (i < H ? 'a' : '') + '">' + (c.results[i] === null ? '–' : '<span class="' + (c.results[i] ? 'pass' : 'fail') + '">' + (c.results[i] ? '✓ Pass' : '✕ Fail') + '</span>') + '</td>').join('') + '</tr>').join('') + '</tbody></table>' : '';
      pages.push('<section class="r-page">' + pageHead('Key performance indicators', 'What each KPI means is explained under its name.') + '<table class="r-tbl r-ratios">' + head('KPI') + '<tbody>' + kr + '</tbody></table>' + cov + '</section>');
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
        '<div class="r-three"><div><h3>' + (d.simple ? L('Discount rate', 'معدل الخصم') : 'Discount rate (WACC)') + '</h3>' + kv((d.simple ? [[L('Required return', 'العائد المطلوب'), pct(d.wacc), 't']] : [['Cost of equity', pct(w.ke)], ['After-tax cost of debt', pct(w.kdAfterTax)], ['Debt / equity weights', pct(w.wd) + ' / ' + pct(w.we)], ['WACC', pct(d.wacc), 't']]).concat([
          [d.terminal === 'exit' ? 'Exit multiple' : 'Long-term growth', d.terminal === 'exit' ? d.exitMultiple.toFixed(1) + 'x' : pct(d.g)], [d.terminal === 'exit' ? 'Implied growth' : 'Implied exit multiple', d.terminal === 'exit' ? pct(d.impliedGrowth) : fmtR(d.impliedMultiple, 'x')]])) + '</div>' +
        '<div><h3>From enterprise to equity value</h3>' + kv([['PV of forecast cash flows', fmtN(d.sumPV)], ['PV of terminal value', fmtN(d.pvTV)], ['Enterprise value', fmtN(d.ev), 't'], ['− Borrowings', fmtN(-b.debt)], ['+ Cash & short-term investments', fmtN(b.cash)],
          ['+ Long-term investments', fmtN(b.invest)], ['Equity value', fmtN(b.equity), 't']].concat(d.simple ? [] : [['Value per share', isFinite(d.perShare) ? cur + ' ' + d.perShare.toFixed(2) : 'n/a', 't'],
          ['Current share price', isFinite(d.price) ? d.price.toFixed(2) : 'n/a'], ['Upside / (downside)', pct(d.upside)]])) + '</div>' +
        '<div><h3>' + (d.simple ? L('Business value sensitivity', 'حساسية قيمة الشركة') : 'Value per share sensitivity') + '</h3><table class="r-tbl r-sens"><thead><tr><th>WACC</th>' + sens.term.map(t => '<th>' + (sens.exit ? t.toFixed(1) + 'x' : pct(t)) + '</th>').join('') + '</tr></thead><tbody>' +
          sens.grid.map((rw, a) => '<tr><td>' + pct(sens.wacc[a]) + '</td>' + rw.map((x, c) => '<td class="' + (a === 2 && c === 2 ? 'ctr' : '') + '">' + (isFinite(x) ? (d.simple ? fmtN(x) : x.toFixed(2)) : 'n/a') + '</td>').join('') + '</tr>').join('') +
          '</tbody></table><p class="r-note">Rows: ' + (d.simple ? L('required return', 'العائد المطلوب') : 'WACC') + '. Columns: ' + (sens.exit ? 'exit EV/EBITDA multiple' : 'long-term growth rate') + '. The boxed cell is the base case.</p></div></div></section>');
    }
    if (o.risks && root.SVRisks) {
      const RK = root.SVRisks, list = RK.all(state, res).filter(r => !r.off), sz = RK.sizeOf(state, res), CATS = RK.CATS();
      const plan = (r, f) => r[f] ? '<span data-noi18n>' + esc(r[f]) + '</span>' : r.sug[f] ? '<span class="r-sug">' + L('Suggested: ', 'مقترح: ') + esc(r.sug[f]) + '</span>' : '–';
      pages.push('<section class="r-page">' + pageHead(L('Risk register', 'سجل المخاطر'),
        L('Risks found from the model numbers, the industry (' + (state.meta.industry ? RK.IND_NAME(state.meta.industry) : 'not set') + ') and the company size (' + RK.SIZE_NAME(sz.key) + '), plus risks added by the user. Score = likelihood × impact (1–25).',
          'مخاطر مستخرجة من أرقام النموذج والنشاط (' + (state.meta.industry ? RK.IND_NAME(state.meta.industry) : 'غير محدد') + ') وحجم الشركة (' + RK.SIZE_NAME(sz.key) + ')، إضافة إلى المخاطر التي أضافها المستخدم. الدرجة = الاحتمال × الأثر (1–25).')) +
        '<table class="r-tbl r-risk"><thead><tr><th>' + L('Risk', 'الخطر') + '</th><th>' + L('Level', 'المستوى') + '</th><th>' + L('Avoid', 'التجنب') + '</th><th>' + L('Transfer', 'النقل') + '</th><th>' + L('Hedge', 'التحوط') + '</th><th>' + L('Owner', 'المسؤول') + '</th></tr></thead><tbody>' +
        list.map(r => '<tr><td><b' + (r.auto ? '' : ' data-noi18n') + '>' + esc(r.title) + '</b><br><span class="r-sug">' + esc(CATS[r.cat] || '') + (r.why ? ' · ' + esc(r.why) : '') + '</span></td><td class="r-lv ' + r.level.k + '">' + esc(r.level.t) + '<br>' + r.like + ' × ' + r.impact + ' = ' + r.score + '</td><td>' + plan(r, 'avoid') + '</td><td>' + plan(r, 'transfer') + '</td><td>' + plan(r, 'hedge') + '</td><td data-noi18n>' + (esc(r.owner) || '–') + '</td></tr>').join('') +
        '</tbody></table></section>');
    }
    if (o.glossary) {
      pages.push('<section class="r-page">' + pageHead('Glossary &amp; method notes') + '<table class="r-kv r-gloss">' + GLOSSARY.map(g => '<tr><td>' + esc(g[0]) + '</td><td>' + esc(g[1]) + '</td></tr>').join('') + '</table>' +
        '<h3>How the forecast works</h3><ul class="r-notes">' +
        '<li>Each line is forecast with its own driver (growth, % of revenue, days of revenue or cost of sales, % of depreciable PP&amp;E, tax rate, payout ratio…).</li>' +
        '<li>Depreciation = rate × (prior gross PP&amp;E + net additions). Tax is charged on profit before tax.</li>' +
        '<li>Existing loans are repaid by their scheduled current portions; interest = (current + long-term + ½ prior current portion) × rate. New loans, leases and the credit line follow the financing schedule.</li>' +
        '<li>Each forecast balance sheet balances through “financing needed” (a cash shortfall) or “surplus cash invested”.</li>' +
        '<li>FCFF excludes interest and all financing flows. Equity value deducts borrowings at the valuation date and adds cash and investments.</li>' +
        '<li>This report was generated from the model inputs; it is an analytical projection, not a guarantee of future results.</li></ul></section>');
    }
    return pages.join('');
  }
  function range(a, b) { const r = []; for (let i = a; i < b; i++) r.push(i); return r; }

  function renderCharts(state, res) {
    const C = root.BudgetCharts, V = res.V, all = range(0, res.N);
    const light = { s1: '#3fb68b', s2: '#ef7b73', s3: '#8a9499', neg: '#d9534f' };
    const ebitda = all.map(i => V.ebit[i] - V.depOpex[i] - V.otherAmort[i]);
    const rev = document.getElementById('rcRev');
    if (rev) {
      C.groupedBars(rev, all.map(i => String(res.years[i])), [
        { name: 'Revenue', values: all.map(i => V.sales[i]), color: light.s1 },
        { name: 'EBITDA', values: ebitda, color: light.s2 },
        { name: 'Net profit', values: all.map(i => V.npaui[i]), color: light.s3 }], fmtN, res.H);
      rev.insertAdjacentHTML('beforeend', '<div class="r-legend"><span><i style="background:' + light.s1 + '"></i>Revenue</span><span><i style="background:' + light.s2 + '"></i>EBITDA</span><span><i style="background:' + light.s3 + '"></i>Net profit</span></div>');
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
    document.title = company + L(' - Financial model report', ' - تقرير النموذج المالي');
    if (root.SVI18n) root.SVI18n.apply(host);
    if (o.noPrint) return; // used for automated PDF rendering (app.html#report)
    const done = () => { document.title = title; host.classList.remove('ready'); host.innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  }

  root.SVReport = { story, issues, open, DEFAULTS, KEY_RATIOS, GLOSSARY };
})(typeof self !== 'undefined' ? self : this);
