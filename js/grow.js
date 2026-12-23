/* Growth plan for micro and small businesses.
   1. ladder()     five steps from "know your numbers" to "ready to expand", judged from the last actual year; the first one
                   not reached is the owner's next step.
   2. breakEven()  the sales needed to cover all costs.
   3. ideas()      seven practical improvements. Each is tried on a copy of the model, so its effect on profit, cash and
                   value comes from the company's own numbers.
   4. apply()      the chosen ideas together, written into the forecast drivers.
   Saved in state.grow[key] = { size, on }. */
(function (root) {
  'use strict';
  const L = (en, ar) => (root.SVI18n ? root.SVI18n.L(en, ar) : en);
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const range = (a, b) => { const r = []; for (let i = a; i < b; i++) r.push(i); return r; };
  const round4 = x => Math.round(x * 1e4) / 1e4;

  // [key, default size, unit, largest size]
  const DEFS = [['price', 3, '%', 50], ['volume', 5, '%', 200], ['cogs', 3, '%', 50], ['costs', 5, '%', 50], ['collect', 10, 'd', 365], ['stock', 10, 'd', 365], ['suppliers', 5, 'd', 180]];
  const TEXT = () => ({
    price: [L('Raise prices a little', 'ارفع أسعارك قليلًا'), L('Prices up by', 'رفع الأسعار بنسبة'), [
      L('Start with the products customers rarely compare, or new customers only.', 'ابدأ بالمنتجات التي نادرًا ما يقارن العملاء أسعارها، أو بالعملاء الجدد فقط.'),
      L('Add something small that customers value: faster delivery, a guarantee, better packaging.', 'أضف قيمة بسيطة يقدّرها العميل: توصيل أسرع أو ضمان أو تغليف أفضل.'),
      L('Review prices every three months so they keep up with your costs.', 'راجع الأسعار كل ثلاثة أشهر حتى تواكب تكاليفك.')]],
    volume: [L('Sell more', 'زد مبيعاتك'), L('Sales volume up by', 'زيادة الكميات المباعة بنسبة'), [
      L('Call past customers first: a repeat sale costs less than finding a new customer.', 'اتصل بعملائك السابقين أولًا: البيع لعميل حالي أقل تكلفة من جذب عميل جديد.'),
      L('Ask happy customers to recommend you, and thank them with a small discount.', 'اطلب من العملاء الراضين ترشيحك لغيرهم، واشكرهم بخصم بسيط.'),
      L('Show your work on WhatsApp and social media every week, with prices and a way to order.', 'اعرض أعمالك على واتساب ووسائل التواصل كل أسبوع مع الأسعار وطريقة الطلب.')]],
    cogs: [L('Buy and make for less', 'خفّض تكلفة الشراء والإنتاج'), L('Cost of sales down by', 'خفض تكلفة المبيعات بنسبة'), [
      L('Get three quotes for your biggest material, twice a year.', 'اطلب ثلاثة عروض أسعار لأكبر خامة تشتريها مرتين في السنة.'),
      L('Buy together with a neighbouring business to reach a bulk price.', 'اشترِ بالاشتراك مع نشاط مجاور للحصول على سعر الجملة.'),
      L('Measure waste for one month, then fix the largest cause.', 'سجّل الهالك لمدة شهر ثم عالج أكبر أسبابه.')]],
    costs: [L('Trim running costs', 'قلّل المصروفات'), L('Running costs down by', 'خفض المصروفات التشغيلية بنسبة'), [
      L('List every monthly payment and cancel what does not bring sales.', 'اكتب كل مصروف شهري وألغِ ما لا يجلب مبيعات.'),
      L('Renegotiate rent, internet and delivery once a year.', 'أعد التفاوض على الإيجار والإنترنت والتوصيل مرة كل سنة.'),
      L('Do not cut what customers notice: quality and service.', 'لا تخفّض ما يلاحظه العميل: الجودة والخدمة.')]],
    collect: [L('Get paid sooner', 'حصّل أموالك أسرع'), L('Customers pay sooner by', 'سداد العملاء أسرع بمقدار'), [
      L('Ask for a deposit when the order is placed.', 'اطلب عربونًا عند تأكيد الطلب.'),
      L('Send the invoice on delivery day and a reminder a week before it is due.', 'أرسل الفاتورة يوم التسليم وتذكيرًا قبل الاستحقاق بأسبوع.'),
      L('Take instant and wallet payments, so paying is easy.', 'اقبل الدفع الفوري والمحافظ الإلكترونية لتسهيل السداد.')]],
    stock: [L('Hold less stock', 'قلّل المخزون'), L('Stock held for fewer days', 'خفض مدة بقاء المخزون بمقدار'), [
      L('Count stock monthly and mark what has not moved for 90 days.', 'اجرد المخزون شهريًا وحدّد ما لم يتحرك منذ 90 يومًا.'),
      L('Sell slow items at a discount to turn them back into cash.', 'بِع الأصناف الراكدة بخصم لتحويلها إلى نقد.'),
      L('Order smaller amounts more often.', 'اطلب كميات أصغر على فترات أقرب.')]],
    suppliers: [L('Agree longer supplier credit', 'اتفق على أجل أطول مع الموردين'), L('Pay suppliers later by', 'تأخير سداد الموردين بمقدار'), [
      L('Ask your two largest suppliers for a few more days, in return for regular orders.', 'اطلب من أكبر موردين لديك أيامًا إضافية مقابل طلبات منتظمة.'),
      L('Always pay on the agreed day: trust earns better terms.', 'ادفع دائمًا في الموعد المتفق عليه: الثقة تمنحك شروطًا أفضل.'),
      L('Do not give up an early-payment discount that is worth more than the delay.', 'لا تتنازل عن خصم السداد المبكر إذا كان أكبر من فائدة التأخير.')]]
  });

  const sizeFor = (state, d) => {
    const s = ((state.grow || {})[d[0]] || {}).size;
    return Math.max(0, Math.min(d[3], s === undefined || s === '' || s === null ? d[1] : num(s)));
  };
  const isOn = (state, key) => !!((state.grow || {})[key] || {}).on;

  /** A copy of the model with these changes ({ price: 3, … }) written into its forecast drivers. */
  function withIdeas(state, res, sizes) {
    const s = JSON.parse(JSON.stringify(state)), V = res.V, H = res.H, idx = range(H, res.N);
    const f = k => 1 + num(sizes[k]) / 100, down = k => 1 - num(sizes[k]) / 100;
    const sales = idx.map(i => V.sales[i] * f('price') * f('volume'));
    const cogs = idx.map(i => -V.cogs[i] * f('volume') * down('cogs')); // a higher price does not raise what the goods cost
    const put = (key, method, values) => { s.assume[key] = { method, values: values.map(round4) }; };
    if (sizes.price || sizes.volume) {
      put('sales', 'value', sales);
      // costs set as a % of revenue stay at the same amount: more revenue does not by itself mean more rent or salaries
      res.lines.filter(l => l.st === 'is' && l.kind === 'in' && l.sign < 0 && ['cogs', 'currentTax', 'commonDiv'].indexOf(l.key) < 0).forEach(l => {
        const a = state.assume[l.key] || {};
        if ((a.method || l.def) === 'pctSales') put(l.key, 'value', idx.map(i => -V[l.key][i]));
      });
    }
    if (sizes.price || sizes.volume || sizes.cogs) { s.useSegments = false; put('sales', 'value', sales); put('cogs', 'value', cogs); }
    if (sizes.costs) put('sga', 'value', idx.map(i => -V.sga[i] * down('costs')));
    const days = (a, b, i) => (b ? Math.abs(a) / Math.abs(b) * 365 : 0);
    if (sizes.collect) put('ar', 'daysSales', idx.map(i => Math.max(0, days(V.ar[i], V.sales[i]) - num(sizes.collect))));
    if (sizes.stock) put('inventory', 'daysCogs', idx.map(i => Math.max(0, days(V.inventory[i], V.cogs[i]) - num(sizes.stock))));
    if (sizes.suppliers) put('ap', 'daysCogs', idx.map(i => days(V.ap[i], V.cogs[i]) + num(sizes.suppliers)));
    return s;
  }
  const cashAt = (V, i) => V.cash[i] + V.mktSec[i] + V.excessSec[i] - V.fundingGap[i];
  function effect(state, res, sizes) {
    const x = root.SV.run(withIdeas(state, res, sizes)), i = res.H;
    return { profit: x.V.npaui[i] - res.V.npaui[i], cash: cashAt(x.V, i) - cashAt(res.V, i), value: x.dcf.bridge.equity - res.dcf.bridge.equity,
      profitNow: res.V.npaui[i], profitNew: x.V.npaui[i], cashNow: cashAt(res.V, i), cashNew: cashAt(x.V, i), valueNow: res.dcf.bridge.equity, valueNew: x.dcf.bridge.equity };
  }

  /** Every idea that fits this business, best effect on first-year cash first. */
  function ideas(state, res) {
    const V = res.V, i = res.H, text = TEXT();
    const fits = { price: V.sales[i] > 0, volume: V.sales[i] > 0, cogs: V.cogs[i] < 0, costs: V.sga[i] < 0, collect: V.ar[i] > 0.5, stock: V.inventory[i] > 0.5, suppliers: V.ap[i] > 0.5 };
    const gm = V.sales[i] ? 1 + V.cogs[i] / V.sales[i] : 0;
    return DEFS.filter(d => fits[d[0]]).map(d => {
      const size = sizeFor(state, d), t = text[d[0]];
      return { key: d[0], size, unit: d[2], max: d[3], on: isOn(state, d[0]), title: t[0], ask: t[1], how: t[2], effect: effect(state, res, { [d[0]]: size }),
        // the share of customers that could leave before a higher price stops paying off
        note: d[0] === 'price' && gm > 0 && size > 0 ? L('Still worth it unless you lose more than ' + (size / 100 / (size / 100 + gm) * 100).toFixed(0) + '% of what you sell.', 'يظل مجديًا ما لم تفقد أكثر من ' + (size / 100 / (size / 100 + gm) * 100).toFixed(0) + '% من مبيعاتك.') : '' };
    }).sort((a, b) => b.effect.cash - a.effect.cash);
  }
  function chosenSizes(state, res) { const o = {}; ideas(state, res).forEach(x => { if (x.on && x.size > 0) o[x.key] = x.size; }); return o; }
  function combined(state, res) { const s = chosenSizes(state, res); return Object.keys(s).length ? effect(state, res, s) : null; }

  /** The model with the chosen ideas built into the forecast, using the same kind of drivers the owner sees (growth %, % of revenue, days). */
  function apply(state, res) {
    const sizes = chosenSizes(state, res), s = withIdeas(state, res, sizes);
    const x = root.SV.run(s, { skipValuation: true }), idx = range(res.H, res.N);
    const asPct = key => { if ((s.assume[key] || {}).method === 'value' && x.V.sales[res.H]) s.assume[key] = { method: 'pctSales', values: idx.map(i => round4(Math.abs(x.V[key][i]) / x.V.sales[i] * 100)) }; };
    if (sizes.price || sizes.volume || sizes.cogs) {
      if (x.V.sales[res.H - 1] > 0) s.assume.sales = { method: 'growth', values: idx.map(i => round4((x.V.sales[i] / x.V.sales[i - 1] - 1) * 100)) };
      asPct('cogs');
    }
    // costs that were a % of revenue go back to a % of revenue
    res.lines.forEach(l => { const a = state.assume[l.key] || {}; if (l.key !== 'cogs' && l.st === 'is' && l.sign < 0 && l.kind === 'in' && (a.method || l.def) === 'pctSales') asPct(l.key); });
    s.grow = {};
    return s;
  }

  /** Sales needed in a year for profit before tax to be zero: fixed costs ÷ gross margin. */
  function breakEven(res, i) {
    const V = res.V, sales = V.sales[i], gm = sales ? (sales + V.cogs[i]) / sales : NaN;
    const fixed = sales + V.cogs[i] - V.npbt[i];
    const need = gm > 0 ? fixed / gm : NaN;
    return { need, sales, month: need / 12, salesMonth: sales / 12, margin: gm, safety: sales ? 1 - need / sales : NaN };
  }

  /** Months of costs that the cash in hand would cover. */
  function cushion(res, i) {
    const V = res.V, costs = -(V.cogs[i] + V.sga[i] + V.rnd[i] + V.provisions[i] + V.interest[i]);
    return costs > 0 ? (V.cash[i] + V.mktSec[i]) / (costs / 12) : NaN;
  }

  /** Five growth steps judged from the last actual year (step 5 also looks at the plan). */
  function ladder(state, res) {
    const V = res.V, R = res.ratios, H = res.H, i = H - 1, sales = V.sales[i] > 0;
    const balanced = range(0, H).every(k => Math.abs(V.check[k]) <= 0.5);
    const months = cushion(res, i), ccc = R.ccc[i];
    const gap = range(H, res.N).some(k => V.fundingGap[k] > 0.5);
    const debt = V.debtCurrent[i] + V.debtNonCurrent[i], cover = R.icEbitda[i];
    const steps = [
      { key: 'numbers', ok: sales && balanced, title: L('Know your numbers', 'اعرف أرقامك'),
        now: !sales ? L('No results typed yet.', 'لم تُدخل نتائج بعد.') : balanced ? L('Your past years are complete and balance.', 'السنوات السابقة مكتملة ومتوازنة.') : L('A past year does not balance yet.', 'إحدى السنوات السابقة غير متوازنة بعد.'),
        todo: L('Keep business money and personal money apart, pay yourself a fixed wage, and write down every sale and every cost each day.', 'افصل مال العمل عن مالك الشخصي، وخصص لنفسك راتبًا ثابتًا، وسجّل كل بيع وكل مصروف يوميًا.') },
      { key: 'profit', ok: sales && V.npaui[i] > 0, title: L('Earn a profit', 'حقق ربحًا'),
        now: sales ? L('Last year kept ' + (R.npatPct[i] * 100).toFixed(1) + '% of sales as profit.', 'بلغ الربح في السنة الماضية ' + (R.npatPct[i] * 100).toFixed(1) + '% من المبيعات.') : '–',
        todo: L('Work out what each product really costs, stop selling at a loss, and raise the prices that are too low.', 'احسب التكلفة الحقيقية لكل منتج، وأوقف البيع بخسارة، وارفع الأسعار المنخفضة.') },
      { key: 'cushion', ok: months >= 1, title: L('Build a cash cushion', 'كوّن احتياطيًا نقديًا'),
        now: isFinite(months) ? L('Cash covers ' + months.toFixed(1) + ' months of costs; aim for at least 1.', 'تغطي النقدية ' + months.toFixed(1) + ' شهر من التكاليف؛ والهدف شهر واحد على الأقل.') : '–',
        todo: L('Move a small part of every week’s sales into a separate account until it covers one month of costs.', 'حوّل جزءًا صغيرًا من مبيعات كل أسبوع إلى حساب منفصل حتى يغطي تكاليف شهر.') },
      { key: 'cycle', ok: isFinite(ccc) && ccc <= 60, title: L('Turn sales into cash quickly', 'حوّل المبيعات إلى نقد بسرعة'),
        now: isFinite(ccc) ? L('Money is tied up for about ' + Math.round(ccc) + ' days; aim for 60 or fewer.', 'تبقى الأموال محجوزة نحو ' + Math.round(ccc) + ' يومًا؛ والهدف 60 يومًا أو أقل.') : '–',
        todo: L('Take deposits, chase late payers every week, and clear stock that does not move.', 'خذ عربونًا، وتابع المتأخرين في السداد أسبوعيًا، وتخلص من المخزون الراكد.') },
      { key: 'expand', ok: sales && !gap && V.npaui[i] > 0 && (debt < 0.5 || !isFinite(cover) || cover >= 3), title: L('Ready to expand', 'جاهز للتوسع'),
        now: gap ? L('The plan still runs short of cash.', 'ما زالت الخطة تعاني من عجز نقدي.') : debt < 0.5 ? L('No loans, and the plan pays for itself.', 'لا توجد قروض، والخطة تموّل نفسها.') : isFinite(cover) ? L('Operating cash covers loan interest ' + cover.toFixed(1) + ' times; lenders like 3 or more.', 'يغطي النقد التشغيلي فوائد القروض ' + cover.toFixed(1) + ' مرة؛ ويفضّل المقرضون 3 مرات أو أكثر.') : '–',
        todo: L('Print the PDF report and take it to a bank or a small-business support agency. Borrow only for something that brings in more than the loan costs.', 'اطبع تقرير PDF وقدّمه إلى بنك أو جهة دعم المشروعات الصغيرة. اقترض فقط لما يدر أكثر من تكلفة القرض.') }
    ];
    const next = steps.findIndex(s => !s.ok);
    return { steps, next: next < 0 ? null : next, done: steps.filter(s => s.ok).length };
  }

  root.SVGrow = { ladder, breakEven, cushion, ideas, combined, apply, withIdeas, DEFS };
})(typeof window !== 'undefined' ? window : globalThis);
