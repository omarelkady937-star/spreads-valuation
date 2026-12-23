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
    ['roe', 'Return on equity', 'Profit after tax earned on the owner’s money in the business.'],
    ['current', 'Current ratio', 'Short-term assets ÷ short-term liabilities. Above 1.0 means short-term obligations are covered.'],
    ['quick', 'Quick ratio', 'Like the current ratio but excluding inventory — the most liquid cover.'],
    ['debtEquity', 'Debt / equity', 'Loans for each 1 of the owner’s money. Lower means less financial risk.'],
    ['netDebtEbitda', 'Net debt / EBITDA', 'Years of operating cash profit needed to repay net debt.'],
    ['icEbitda', 'Interest cover (EBITDA)', 'How many times operating cash profit covers interest expense.'],
    ['arDays', 'Receivable days', 'Average days customers take to pay.'],
    ['invDays', 'Inventory days', 'Days of cost of sales held as stock.'],
    ['apDays', 'Payable days', 'Average days taken to pay suppliers.'],
    ['ccc', 'Cash conversion cycle', 'Receivable days + inventory days − payable days: how long cash is tied up in operations.'],
    ['roa', 'Return on assets', 'Profit after tax earned on everything the business owns.'],
    ['nwc', 'Net working capital', 'Short-term assets less short-term liabilities: the cushion for daily running.'],
    ['opm', 'Operating margin', 'Profit left after all running costs, before interest and tax.'],
    ['niGrowth', 'Net profit growth', 'How fast profit grows year on year.']
  ];
  const GLOSSARY = [
    ['A / E', 'Actual (historical) year / Estimated (projected) year.'],
    ['Operating profit', 'Sales less all running costs and depreciation, before interest and tax.'],
    ['EBITDA', 'Operating profit before depreciation: close to the cash the business earns from its daily work.'],
    ['Net profit', 'What is left for the owner after all costs, interest and tax.'],
    ['Working capital', 'Money tied up in stock and unpaid customer invoices, less what is owed to suppliers.'],
    ['Free cash flow', 'Cash left after running the business and buying equipment.'],
    ['Cash shortfall', 'Cash the plan is missing; it needs a loan, an overdraft or money from the owner.'],
    ['Required return', 'The yearly return an owner or buyer wants for the risk of the business. It turns future cash into today’s value.'],
    ['Business value', 'Today’s value of the cash the business is expected to earn, less loans, plus cash in hand.'],
    ['Break-even', 'The sales that cover all costs, with no profit and no loss.']
  ];

  /** Plain-language summary paragraphs (HTML). */
  function story(state, res) {
    const V = res.V, H = res.H, N = res.N, P = res.P, d = res.dcf, y = res.years, cur = state.meta.currency || '';
    setUnits(state.meta.units);
    const s0 = V.sales[H - 1], s1 = V.sales[N - 1];
    const cagr = Math.pow(s1 / s0, 1 / P) - 1;
    const m0 = res.ratios.npatPct[H - 1], m1 = res.ratios.npatPct[N - 1];
    const peakGap = Math.max.apply(null, V.fundingGap.slice(H));
    const gapYear = y[H + V.fundingGap.slice(H).indexOf(peakGap)];
    const out = [];
    const amt = v => '<b>' + cur + ' ' + big(v) + '</b>';
    const trend = isFinite(m0) && isFinite(m1) ? (m1 > m0 + 0.002 ? L(' (improving)', ' (في تحسن)') : m1 < m0 - 0.002 ? L(' (declining)', ' (في تراجع)') : L(' (broadly stable)', ' (مستقر تقريبًا)')) : '';
    const per = m => (isFinite(m) ? (m * 100).toFixed(0) : 'n/a');
    out.push(L('Sales are expected to go from ' + amt(s0) + ' in ' + y[H - 1] + ' to ' + amt(s1) + ' in ' + y[N - 1] + ', about <b>' + pct(cagr) + ' a year</b>. Out of every 100 of sales, ' + per(m0) + ' is left as profit now and <b>' + per(m1) + '</b> in ' + y[N - 1] + trend + '.',
      'من المتوقع أن ترتفع المبيعات من ' + amt(s0) + ' في ' + y[H - 1] + ' إلى ' + amt(s1) + ' في ' + y[N - 1] + '، أي نحو <b>' + pct(cagr) + ' سنويًا</b>. ومن كل 100 مبيعات يتبقى ' + per(m0) + ' ربحًا الآن و<b>' + per(m1) + '</b> في ' + y[N - 1] + trend + '.'));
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
    out.push(isFinite(d.bridge.equity)
      ? L('At a required return of <b>' + pct(d.wacc) + '</b> a year, the business is worth about ' + amt(d.bridge.equity) + ' after repaying its loans. About ' + pct(d.tvShare) + ' of the value before loans comes from the years after ' + y[N - 1] + ', so treat it as an estimate.',
        'بعائد مطلوب <b>' + pct(d.wacc) + '</b> سنويًا، تساوي الشركة نحو ' + amt(d.bridge.equity) + ' بعد سداد قروضها. ويأتي نحو ' + pct(d.tvShare) + ' من القيمة قبل القروض من السنوات التالية لسنة ' + y[N - 1] + '، لذا اعتبرها تقديرًا.')
      : L('The value cannot be worked out until the required return is higher than the long-term growth rate.', 'لا يمكن حساب القيمة حتى يكون العائد المطلوب أعلى من معدل النمو طويل الأجل.'));
    return out;
  }

  function issues(res) {
    const V = res.V, list = [];
    for (let i = 0; i < res.N; i++) if (Math.abs(V.check[i]) > 0.5) list.push(L('Balance sheet does not balance in ', 'الميزانية غير متوازنة في ') + res.years[i]);
    for (let i = res.H; i < res.N; i++) if (Math.abs(res.cf.reconcile[i]) > 0.5) list.push(L('Cash flow does not reconcile in ', 'التدفق النقدي غير مطابق في ') + res.years[i]);
    return list;
  }

  // ------------------------------------------------------------------ report document
  const DEFAULTS = { summary: true, assumptions: true, is: true, bs: true, cf: true, ratios: true, valuation: true, risks: true, grow: true, glossary: true, years: 'compact', preparedBy: '' };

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
        [L('Business value', 'قيمة الشركة'), fmtN(d.bridge.equity), L('after repaying loans', 'بعد سداد القروض')],
        [L('Required return', 'العائد المطلوب'), pct(d.wacc), L('a year', 'سنويًا')],
        [L('Sales in ' + res.years[N - 1], 'المبيعات في ' + res.years[N - 1]), fmtN(V.sales[N - 1]), L('last year: ', 'السنة الأخيرة: ') + fmtN(V.sales[H - 1])],
        [L('Profit in ' + res.years[N - 1], 'الربح في ' + res.years[N - 1]), fmtN(V.npaui[N - 1]), L('last year: ', 'السنة الأخيرة: ') + fmtN(V.npaui[H - 1])],
        [L('Largest cash shortfall', 'أكبر عجز نقدي'), fmtN(Math.max.apply(null, V.fundingGap.slice(H))), L('to be financed', 'يحتاج تمويلًا')]
      ];
      const probs = issues(res);
      pages.push('<section class="r-page r-cover">' +
        '<div class="r-title"><div class="r-kicker">' + L('Business plan and value report', 'تقرير خطة الشركة وقيمتها') + '</div><h1>' + esc(company) + '</h1>' +
        '<p class="r-meta">' + L('Prepared ' + esc(today) + (o.preparedBy ? ' by ' + esc(o.preparedBy) : '') + ' · Actual ' + res.years[0] + '–' + res.years[H - 1] + ' · Forecast ' + res.years[H] + '–' + res.years[N - 1] + ' · Amounts in ' + esc(units),
          'أُعدّ في ' + esc(today) + (o.preparedBy ? ' بواسطة ' + esc(o.preparedBy) : '') + ' · فعلي ' + res.years[0] + '–' + res.years[H - 1] + ' · متوقع ' + res.years[H] + '–' + res.years[N - 1] + ' · المبالغ بـ' + esc(units)) + '</p></div>' +
        '<div class="r-tiles">' + tiles.map(t => '<div class="r-tile"><div class="k">' + esc(t[0]) + '</div><div class="v">' + t[1] + '</div><div class="s">' + esc(t[2]) + '</div></div>').join('') + '</div>' +
        '<h3>Summary</h3>' + story(state, res).map(p => '<p class="r-story">' + p + '</p>').join('') +
        '<div class="r-checks ' + (probs.length ? 'bad' : 'ok') + '">' + (probs.length ? L('⚠ Model checks: ', '⚠ فحوص النموذج: ') + esc(probs.join(L('; ', '؛ '))) : L('✓ Model checks passed: the balance sheet balances in every year and the projected cash flow reconciles to the change in cash.', '✓ اجتازت فحوص النموذج: الميزانية متوازنة في كل سنة والتدفق النقدي المتوقع يطابق التغير في النقدية.')) + '</div>' +
        '<h3>Key figures</h3><table class="r-tbl r-small">' + head(units) + '<tbody>' +
        tr('Revenue', V.sales) + tr('Revenue growth', res.ratios.salesGrowth, '', pct) + tr('Net profit', V.npaui, 'b') + tr('Net margin', res.ratios.npatPct, '', pct) +
        tr('Free cash flow', res.cf.fcf) + tr('Cash in hand and bank', V.cash.map((c, i) => c + V.mktSec[i] + V.excessSec[i])) + tr('Cash shortfall to finance', V.fundingGap) + '</tbody></table>' +
        '</section>');
      pages.push('<section class="r-page">' + pageHead('Performance at a glance', 'Lighter bars are actual years; the rest are forecasts.') +
        '<div class="r-chart-title">' + L('Sales and profit after tax', 'المبيعات والربح بعد الضريبة') + '</div><div class="chart r-chart" id="rcRev"></div>' +
        '<div class="r-chart-title">' + L('Cash at the end of each year (below the line: a shortfall)', 'النقد في نهاية كل سنة (أسفل الخط: عجز)') + '</div><div class="chart r-chart" id="rcFcff"></div></section>');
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
        '<p class="r-note">' + L('Business value uses a required return of ' + pct(d.wacc) + ', tax of ' + v.taxRate + '% and ' + (d.terminal === 'exit' ? 'a sale at ' + d.exitMultiple.toFixed(1) + ' years of cash profit' : 'long-term growth of ' + pct(d.g)) + '.',
          'تعتمد قيمة الشركة على عائد مطلوب ' + pct(d.wacc) + ' وضريبة ' + v.taxRate + '% و' + (d.terminal === 'exit' ? 'بيع مقابل ' + d.exitMultiple.toFixed(1) + ' سنة من الربح النقدي' : 'نمو طويل الأجل ' + pct(d.g)) + '.') + '</p></section>');
    }

    const stmtTable = (secs) => secs.map(sec => {
      const lines = res.lines.filter(l => l.st === sec && !l.check && (l.total || l.grand || nonZero(V[l.key])));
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
      const r = d.rows, ks = r.year.map((_, k) => k), b = d.bridge;
      const vrow = (label, a, cls) => '<tr class="' + (cls || '') + '"><td>' + label + '</td>' + ks.map(k => '<td class="' + (isFinite(a[k]) && Math.round(a[k]) < 0 ? 'neg' : '') + '">' + fmtN(a[k]) + '</td>').join('') + '</tr>';
      const sens = SV.dcfSensitivity(state, res, [-2, -1, 0, 1, 2], d.terminal === 'exit' ? [-2, -1, 0, 1, 2] : [-1, -0.5, 0, 0.5, 1]);
      const kv = rows => '<table class="r-kv">' + rows.map(x => '<tr class="' + (x[2] || '') + '"><td>' + x[0] + '</td><td>' + x[1] + '</td></tr>').join('') + '</table>';
      pages.push('<section class="r-page">' + pageHead(L('Business value', 'قيمة الشركة'), L('Cash the business is expected to earn, turned into its value at the end of ' + d.valuationYear + ' with a required return of ' + pct(d.wacc) + ' a year.', 'النقد المتوقع أن تكسبه الشركة محولًا إلى قيمته في نهاية ' + d.valuationYear + ' بعائد مطلوب ' + pct(d.wacc) + ' سنويًا.')) +
        '<table class="r-tbl r-small"><thead><tr><th>' + esc(units) + '</th>' + r.year.map(y => '<th>' + y + 'E</th>').join('') + '</tr></thead><tbody>' +
        vrow(L('Operating profit', 'الربح التشغيلي'), r.ebit) + vrow(L('− Tax on it', '− الضريبة عليه'), r.taxOnEbit) + vrow(L('+ Depreciation (not paid in cash)', '+ الإهلاك (لا يُدفع نقدًا)'), r.da) + vrow(L('− Equipment bought', '− شراء المعدات'), r.capex) + vrow(L('± Cash tied up in stock and unpaid invoices', '± نقد محجوز في المخزون والفواتير غير المحصلة'), r.chgWC) +
        vrow(L('Cash the business earns', 'النقد الذي تكسبه الشركة'), r.fcff, 't') + vrow(L('What it is worth today', 'قيمته اليوم'), r.pv, 'b') + '</tbody></table>' +
        '<div class="r-three r-two"><div><h3>' + L('What the business is worth', 'كم تساوي الشركة') + '</h3>' + kv([[L('Cash earned in the forecast years', 'النقد المكتسب في سنوات التوقع'), fmtN(d.sumPV)], [L('Cash earned after that', 'النقد المكتسب بعد ذلك'), fmtN(d.pvTV)], [L('The whole business', 'الشركة كاملة'), fmtN(d.ev), 't'],
          [L('− Loans still owed', '− القروض المتبقية'), fmtN(-b.debt)], [L('+ Cash in hand', '+ النقد المتاح'), fmtN(b.cash)]].concat(Math.abs(b.invest) > 0.5 ? [['+ Long-term investments', fmtN(b.invest)]] : [], [[L('Business value', 'قيمة الشركة'), fmtN(b.equity), 't']])) + '</div>' +
        '<div><h3>' + L('If things turn out differently', 'إذا تغيرت الظروف') + '</h3><table class="r-tbl r-sens"><thead><tr><th>' + L('Return', 'العائد') + '</th>' + sens.term.map(t => '<th>' + (sens.exit ? t.toFixed(1) + 'x' : pct(t)) + '</th>').join('') + '</tr></thead><tbody>' +
          sens.grid.map((rw, a) => '<tr><td>' + pct(sens.wacc[a]) + '</td>' + rw.map((x, c) => '<td class="' + (a === 2 && c === 2 ? 'ctr' : '') + '">' + fmtN(x) + '</td>').join('') + '</tr>').join('') +
          '</tbody></table><p class="r-note">' + L('Rows: required return. Columns: ' + (sens.exit ? 'years of cash profit paid at sale' : 'long-term growth') + '. The boxed cell is the current choice.', 'الصفوف: العائد المطلوب. الأعمدة: ' + (sens.exit ? 'عدد سنوات الربح النقدي عند البيع' : 'النمو طويل الأجل') + '. الخلية المحددة هي الاختيار الحالي.') + '</p></div></div></section>');
    }
    if (o.risks && root.SVRisks) {
      const RK = root.SVRisks, list = RK.all(state, res).filter(r => !r.off), sz = RK.sizeOf(state, res);
      const avoid = r => r.avoid ? '<span data-noi18n>' + esc(r.avoid) + '</span>' : r.sug ? '<span class="r-sug">' + L('Suggested: ', 'مقترح: ') + esc(r.sug) + '</span>' : '–';
      pages.push('<section class="r-page">' + pageHead(L('Risks and how to avoid them', 'المخاطر وكيفية تجنبها'),
        L('Risks found from the model numbers, the industry (' + (state.meta.industry ? RK.IND_NAME(state.meta.industry) : 'not set') + ') and the company size (' + RK.SIZE_NAME(sz.key) + '), plus risks added by the user.',
          'مخاطر مستخرجة من أرقام النموذج والنشاط (' + (state.meta.industry ? RK.IND_NAME(state.meta.industry) : 'غير محدد') + ') وحجم الشركة (' + RK.SIZE_NAME(sz.key) + ')، إضافة إلى المخاطر التي أضافها المستخدم.')) +
        '<table class="r-tbl r-risk"><thead><tr><th>' + L('Type of risk', 'نوع الخطر') + '</th><th>' + L('Risk', 'الخطر') + '</th><th>' + L('Level', 'المستوى') + '</th><th>' + L('How to avoid it', 'كيف تتجنبه') + '</th></tr></thead><tbody>' +
        RK.byType(list).map(g => g.risks.map(r => '<tr><td>' + esc(g.name) + '</td><td><b' + (r.auto ? '' : ' data-noi18n') + '>' + esc(r.title) + '</b>' + (r.why ? '<br><span class="r-sug">' + esc(r.why) + '</span>' : '') + '</td><td class="r-lv ' + (r.auto ? r.level.k : '') + '">' + (r.auto ? esc(r.level.t) : '–') + '</td><td>' + avoid(r) + '</td></tr>').join('')).join('') +
        '</tbody></table></section>');
    }
    if (o.grow && root.SVGrow) {
      const G = root.SVGrow, lad = G.ladder(state, res), be = G.breakEven(res, H - 1), list = G.ideas(state, res), sg = v => (Math.abs(v) < 0.5 ? '–' : (v > 0 ? '+' : '') + fmtN(v));
      pages.push('<section class="r-page">' + pageHead(L('Growth plan', 'خطة النمو'), isFinite(be.need) ? L('Sales of ' + fmtN(be.month) + ' a month cover all costs; the business sells about ' + fmtN(be.salesMonth) + ' a month.', 'مبيعات ' + fmtN(be.month) + ' شهريًا تغطي كل التكاليف؛ وتبيع الشركة نحو ' + fmtN(be.salesMonth) + ' شهريًا.') : '') +
        '<h3>' + L('Growth steps', 'خطوات النمو') + '</h3><table class="r-tbl r-risk"><tbody>' + lad.steps.map((s, k) => '<tr><td>' + (s.ok ? '✓ ' : (k + 1) + '. ') + '<b>' + esc(s.title) + '</b></td><td>' + esc(s.now) + '</td><td>' + (s.ok ? '' : esc(s.todo)) + '</td></tr>').join('') + '</tbody></table>' +
        (list.length ? '<h3>' + L('Ideas tested on these numbers', 'أفكار مجرّبة على هذه الأرقام') + '</h3><table class="r-tbl r-small"><thead><tr><th>' + L('Idea', 'الفكرة') + '</th><th>' + L('Profit a year', 'الربح السنوي') + '</th><th>' + L('Cash after a year', 'النقد بعد سنة') + '</th><th>' + L('Business value', 'قيمة الشركة') + '</th></tr></thead><tbody>' +
          list.map(x => '<tr><td>' + (x.on ? '✓ ' : '') + '<b>' + esc(x.title) + '</b><div class="r-expl">' + esc(x.ask) + ' ' + x.size + (x.unit === '%' ? '%' : L(' days', ' يوم')) + '</div></td><td>' + sg(x.effect.profit) + '</td><td>' + sg(x.effect.cash) + '</td><td>' + sg(x.effect.value) + '</td></tr>').join('') + '</tbody></table>' : '') + '</section>');
    }
    if (o.glossary) {
      pages.push('<section class="r-page">' + pageHead('Glossary &amp; method notes') + '<table class="r-kv r-gloss">' + GLOSSARY.map(g => '<tr><td>' + esc(g[0]) + '</td><td>' + esc(g[1]) + '</td></tr>').join('') + '</table>' +
        '<h3>How the forecast works</h3><ul class="r-notes">' +
        '<li>' + L('Each line is forecast from its own assumption: growth, a % of sales, days to pay, or an amount.', 'يُتوقع كل بند من افتراضه الخاص: نمو أو نسبة من المبيعات أو أيام سداد أو مبلغ.') + '</li>' +
        '<li>' + L('When the plan runs short, the missing cash is shown as a shortfall; when it has more than it needs, as extra cash.', 'عند نقص النقد يظهر كعجز، وعند زيادته يظهر كفائض نقدي.') + '</li>' +
        '<li>' + L('Each growth idea is tried on a copy of this plan, with running costs held at the same amount when sales rise.', 'تُجرَّب كل فكرة نمو على نسخة من هذه الخطة مع ثبات المصروفات التشغيلية عند زيادة المبيعات.') + '</li>' +
        '<li>This report was generated from the model inputs; it is an analytical projection, not a guarantee of future results.</li></ul></section>');
    }
    return pages.join('');
  }
  function range(a, b) { const r = []; for (let i = a; i < b; i++) r.push(i); return r; }

  function renderCharts(state, res) {
    const C = root.BudgetCharts, V = res.V, all = range(0, res.N);
    const light = { s1: '#3fb68b', s2: '#ef7b73', s3: '#8a9499', neg: '#d9534f' };
    const rev = document.getElementById('rcRev');
    if (rev) {
      C.groupedBars(rev, all.map(i => String(res.years[i])), [
        { name: L('Sales', 'المبيعات'), values: all.map(i => V.sales[i]), color: light.s1 },
        { name: L('Profit after tax', 'الربح بعد الضريبة'), values: all.map(i => V.npaui[i]), color: light.s2 }], fmtN, res.H);
      rev.insertAdjacentHTML('beforeend', '<div class="r-legend"><span><i style="background:' + light.s1 + '"></i>' + L('Sales', 'المبيعات') + '</span><span><i style="background:' + light.s2 + '"></i>' + L('Profit after tax', 'الربح بعد الضريبة') + '</span></div>');
    }
    const f = document.getElementById('rcFcff');
    if (f) C.divergingBars(f, all.map(i => String(res.years[i])), all.map(i => V.cash[i] + V.mktSec[i] + V.excessSec[i] - V.fundingGap[i]), fmtN, { pos: light.s1, neg: light.neg });
  }

  /** Build the report and open the print dialog ("Save as PDF"). */
  function open(state, res, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const host = document.getElementById('report');
    const company = state.meta.company || 'Company';
    host.innerHTML = '<style>@page { size: A4 landscape; margin: 12mm 12mm 14mm; @bottom-left { content: "' + company.replace(/["\\]/g, '') + L(' · Business plan and value report', ' · تقرير خطة الشركة وقيمتها') + '"; font: 8pt "Segoe UI", sans-serif; color: #85837d; } @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt "Segoe UI", sans-serif; color: #85837d; } }</style>' + build(state, res, o);
    host.classList.add('ready');
    renderCharts(state, res);
    const title = document.title;
    document.title = company + L(' - Business plan and value report', ' - تقرير خطة الشركة وقيمتها');
    if (root.SVI18n) root.SVI18n.apply(host);
    if (o.noPrint) return; // used for automated PDF rendering (app.html#report)
    const done = () => { document.title = title; host.classList.remove('ready'); host.innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  }

  root.SVReport = { story, issues, open, DEFAULTS, KEY_RATIOS, GLOSSARY };
})(typeof self !== 'undefined' ? self : this);
