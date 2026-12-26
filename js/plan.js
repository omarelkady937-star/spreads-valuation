/* For people starting out: a quick idea test, a guided business plan and best / worst case scenarios.
   judge()      a few questions → profit a month, break-even, lowest cash in year one, a score and what to do next.
   toModel()    turns those answers into a full forecast (one product, one "before opening" year).
   SECTIONS()   the business plan, section by section; answers are kept in state.plan.
   scenarios()  the forecast if things go worse or better, side by side with the current one. */
(function (root) {
  'use strict';
  const L = (en, ar) => (root.SVI18n ? root.SVI18n.L(en, ar) : en);
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };

  // [key, question, help, unit: money | units | months | % | text]
  const QUESTIONS = () => [
    ['name', L('What will you sell?', 'ماذا ستبيع؟'), L('One main product or service is enough.', 'يكفي منتج أو خدمة رئيسية واحدة.'), 'text'],
    ['price', L('Price of one sale', 'سعر البيع للوحدة'), L('What one customer pays each time.', 'ما يدفعه العميل في كل مرة.'), 'money'],
    ['cost', L('Direct cost of one sale', 'التكلفة المباشرة للوحدة'), L('Materials, packaging, delivery.', 'الخامات والتغليف والتوصيل.'), 'money'],
    ['units', L('Sales a month once running', 'عدد المبيعات شهريًا بعد الاستقرار'), L('A number you could defend, not a hope.', 'رقم واقعي يمكنك الدفاع عنه.'), 'units'],
    ['ramp', L('Months to reach that', 'عدد الشهور للوصول إليه'), L('Sales are assumed to rise evenly.', 'يُفترض أن ترتفع المبيعات بالتساوي.'), 'months'],
    ['fixed', L('Running costs a month', 'المصروفات الشهرية'), L('Rent, salaries, your own wage, internet.', 'الإيجار والرواتب وراتبك والإنترنت.'), 'money'],
    ['setup', L('Cost to open', 'تكلفة التأسيس'), L('Equipment, fit-out, licences.', 'المعدات والتجهيز والتراخيص.'), 'money'],
    ['money', L('Money you have for it', 'المال المتاح لديك'), L('Savings and family money, not loans.', 'مدخرات وأموال العائلة دون قروض.'), 'money'],
    ['growth', L('Growth a year after that', 'النمو السنوي بعد ذلك'), L('In the number of sales.', 'في عدد المبيعات.'), '%']
  ];
  const PROOF = () => [['', L('Choose…', 'اختر…')], ['none', L('Nobody yet, it is my own view', 'لا أحد بعد، هذا رأيي')], ['talk', L('I asked possible customers', 'سألت عملاء محتملين')], ['promise', L('Some promised to buy', 'وعد بعضهم بالشراء')], ['paid', L('Some have already paid', 'دفع بعضهم بالفعل')]];

  const EXAMPLE = () => ({ name: L('Home-made meal box', 'وجبة منزلية جاهزة'), price: 180, cost: 95, units: 600, ramp: 6, fixed: 28000, setup: 90000, money: 200000, growth: 10, proof: 'talk' });

  function judge(q) {
    q = q || {};
    const price = num(q.price), cost = num(q.cost), units = num(q.units), fixed = num(q.fixed), setup = num(q.setup), money = num(q.money), ramp = Math.max(1, Math.min(12, Math.round(num(q.ramp)) || 1));
    if (!(price > 0 && units > 0) || q.cost === '' || q.cost == null || q.fixed === '' || q.fixed == null) return null;
    const each = price - cost, margin = each / price, month = units * each - fixed;
    const need = each > 0 ? Math.ceil(fixed / each) : Infinity;
    let cash = money - setup, low = cash, lowAt = 0, year = 0; const path = [];
    for (let m = 1; m <= 12; m++) {
      const n = units * Math.min(1, m / ramp); year += n; cash += n * each - fixed; path.push(cash);
      if (cash < low) { low = cash; lowAt = m; }
    }
    const back = month > 0 ? setup / month : Infinity, cover = need > 0 ? units / need : each > 0 ? Infinity : 0;
    const lvl = (v, good, ok) => (v >= good ? 2 : v >= ok ? 1 : 0), one = x => (Math.round(x * 10) / 10).toLocaleString('en-US'), n0 = x => Math.round(x).toLocaleString('en-US');
    const spare = fixed + units * cost; // one month of costs
    const signals = [
      { key: 'margin', w: 20, lv: lvl(margin, 0.4, 0.2), t: L('Profit on each sale', 'الربح من كل عملية بيع'), d: each > 0 ? L(n0(each) + ' kept from each sale, ' + Math.round(margin * 100) + '% of the price.', 'يتبقى ' + n0(each) + ' من كل عملية بيع، أي ' + Math.round(margin * 100) + '% من السعر.') : L('Each sale costs as much as it brings in, or more.', 'تكلفة كل عملية بيع تساوي سعرها أو تزيد عليه.'),
        todo: L('Raise the price or find a cheaper supplier before anything else.', 'ارفع السعر أو ابحث عن مورد أرخص قبل أي شيء آخر.') },
      { key: 'cover', w: 25, lv: lvl(cover, 1.5, 1), t: L('Sales against break-even', 'المبيعات مقابل نقطة التعادل'), d: isFinite(need) ? L('You need ' + n0(need) + ' sales a month to cover costs; you expect ' + n0(units) + '.', 'تحتاج ' + n0(need) + ' عملية بيع شهريًا لتغطية التكاليف؛ وتتوقع ' + n0(units) + '.') : L('No number of sales covers the costs at this price.', 'لا يوجد عدد مبيعات يغطي التكاليف بهذا السعر.'),
        todo: L('Start with lower running costs: a smaller place, part-time help, or working from home.', 'ابدأ بمصروفات أقل: مكان أصغر أو مساعدة جزئية أو العمل من المنزل.') },
      { key: 'cash', w: 25, lv: low < 0 ? 0 : low >= spare ? 2 : 1, t: L('Cash in the first year', 'النقد في السنة الأولى'), d: low < 0 ? L('You run out: ' + n0(-low) + ' more is needed' + (lowAt ? ' by month ' + lowAt : ' before opening') + '.', 'ينفد النقد: تحتاج ' + n0(-low) + ' إضافية ' + (lowAt ? 'بحلول الشهر ' + lowAt : 'قبل الافتتاح') + '.') : L('The lowest point is ' + n0(low) + (lowAt ? ' in month ' + lowAt : ' at opening') + '.', 'أدنى رصيد هو ' + n0(low) + (lowAt ? ' في الشهر ' + lowAt : ' عند الافتتاح') + '.'),
        todo: L('Open with less equipment, or find the missing money before you sign a lease.', 'افتتح بمعدات أقل، أو وفّر المبلغ الناقص قبل توقيع عقد الإيجار.') },
      { key: 'back', w: 10, lv: back <= 18 ? 2 : back <= 36 ? 1 : 0, t: L('Time to earn back the opening cost', 'مدة استرداد تكلفة التأسيس'), d: isFinite(back) ? L('About ' + one(back) + ' months once sales are steady.', 'نحو ' + one(back) + ' شهر بعد استقرار المبيعات.') : L('It is not earned back at these numbers.', 'لا تُسترد بهذه الأرقام.'),
        todo: L('Rent or buy used equipment to lower the opening cost.', 'استأجر أو اشترِ معدات مستعملة لخفض تكلفة التأسيس.') },
      { key: 'proof', w: 20, lv: { paid: 2, promise: 2, talk: 1 }[q.proof] || 0, t: L('Proof that people will buy', 'دليل على وجود مشترين'), d: { paid: L('Customers have already paid.', 'دفع عملاء بالفعل.'), promise: L('Some customers promised to buy.', 'وعد بعض العملاء بالشراء.'), talk: L('You asked, but nobody has committed yet.', 'سألت، لكن لم يلتزم أحد بعد.') }[q.proof] || L('No customer has confirmed it yet.', 'لم يؤكد أي عميل ذلك بعد.'),
        todo: L('Sell to ten people first, even by hand, at the full price.', 'بِع لعشرة أشخاص أولًا ولو يدويًا وبالسعر الكامل.') }
    ];
    const score = Math.round(signals.reduce((s, x) => s + x.w * x.lv / 2, 0));
    // losing money on each sale, never breaking even or running out of cash cannot be offset by good marks elsewhere
    const stop = each <= 0 || month <= 0, verdict = stop ? 'no' : low < 0 || score < 70 ? 'fix' : 'go';
    return { each, margin, month, need, low, lowAt, back, year, path, signals, score, verdict, todo: signals.filter(s => s.lv < 2).sort((a, b) => a.lv - b.lv || b.w - a.w).slice(0, 3), units, ramp, fixed, setup, money };
  }

  /** A full model from the answers. The one past year is the year before opening: only the owner's money. */
  function toModel(old, q) {
    const j = judge(q), P = 5, now = new Date(), first = now.getFullYear() - (now.getMonth() >= 9 ? 0 : 1), s = root.SVStore.empty(1, P, first);
    const rep = v => new Array(P).fill(v), g = 1 + num(q.growth) / 100, r2 = x => Math.round(x * 100) / 100;
    s.meta.company = q.company || q.name || s.meta.company;
    s.meta.currency = (old.meta || {}).currency || s.meta.currency; s.meta.industry = q.industry || ''; s.meta.startup = true;
    s.hist = { reOpening0: 0, cash: [j.money], common: [j.money] };
    s.useSegments = true;
    const vol = [Math.round(j.year)]; for (let k = 1; k < P; k++) vol.push(Math.round(num(q.units) * 12 * Math.pow(g, k - 1)));
    s.segments = [{ id: root.SVStore.uid('r'), name: q.name || L('Product 1', 'منتج 1'), enabled: true, histVolume: [], histPrice: [], volume: { method: 'value', values: vol }, price: { method: 'value', values: rep(num(q.price)) }, cogsPct: rep(r2(num(q.cost) / num(q.price) * 100)) }];
    const set = (k, method, v) => { s.assume[k] = { method, values: rep(v) }; };
    set('sga', 'value', num(q.fixed) * 12); set('depOpex', 'pctGrossPlant', 20); set('currentTax', 'taxRate', 22.5); set('commonDiv', 'payout', 0);
    set('cash', 'pctSales', 5); set('ar', 'daysSales', 0); set('inventory', 'daysCogs', 0); set('ap', 'daysCogs', 0);
    s.fixedAssets.additions = { land: rep(0), building: rep(0), machinery: [num(q.setup)].concat(new Array(P - 1).fill(0)), cip: rep(0) };
    s.idea = Object.assign({}, q); s.plan = Object.assign({}, old.plan);
    return s;
  }

  // ---------------------------------------------------------------- business plan
  const SECTIONS = () => [
    ['problem', L('The opportunity', 'الفرصة'), L('What problem do customers have today, and how do they solve it now?', 'ما المشكلة التي يواجهها العملاء اليوم، وكيف يحلونها الآن؟'), L('Example: offices nearby have no healthy lunch under 200, so staff order fast food.', 'مثال: لا يوجد غداء صحي بأقل من 200 قرب المكاتب، فيطلب الموظفون وجبات سريعة.')],
    ['offer', L('Products and services', 'المنتجات والخدمات'), L('What do you sell, at what price, and why is it better?', 'ماذا تبيع وبأي سعر ولماذا هو أفضل؟'), L('Example: three fresh meals a day, delivered before 1 pm, with a weekly plan.', 'مثال: ثلاث وجبات طازجة يوميًا تصل قبل الواحدة ظهرًا مع اشتراك أسبوعي.')],
    ['customers', L('Customers', 'العملاء'), L('Who buys, how many are there near you, and how often do they buy?', 'من يشتري وكم عددهم بالقرب منك وكم مرة يشترون؟'), L('Example: about 2,000 office workers within 3 km; we aim for 30 orders a day.', 'مثال: نحو 2,000 موظف في نطاق 3 كم؛ ونستهدف 30 طلبًا يوميًا.')],
    ['rivals', L('Competitors', 'المنافسون'), L('Who else do customers choose, and what do they do well and badly?', 'من يختاره العملاء غيرك، وما نقاط قوته وضعفه؟'), L('Example: two restaurants; good taste, but slow and expensive delivery.', 'مثال: مطعمان؛ الطعم جيد لكن التوصيل بطيء ومكلف.')],
    ['selling', L('Marketing and sales', 'التسويق والمبيعات'), L('How will people hear about you, and how do they order and pay?', 'كيف سيعرفك الناس، وكيف يطلبون ويدفعون؟'), L('Example: free tasting in five offices, then orders on WhatsApp.', 'مثال: تذوق مجاني في خمسة مكاتب ثم الطلب عبر واتساب.')],
    ['team', L('Team and operations', 'الفريق والتشغيل'), L('Who does the work, where, and with which suppliers and licences?', 'من يؤدي العمل وأين ومع أي موردين وتراخيص؟'), L('Example: two cooks, one driver, a rented kitchen, a food licence.', 'مثال: طاهيان وسائق ومطبخ مستأجر ورخصة أغذية.')],
    ['steps', L('Milestones', 'المراحل الرئيسية'), L('What will be done by when, in the next 12 months?', 'ما الذي سيُنجز ومتى خلال 12 شهرًا القادمة؟'), L('Example: March, licence. April, first 50 customers. September, second driver.', 'مثال: مارس، الرخصة. أبريل، أول 50 عميلًا. سبتمبر، سائق ثانٍ.')],
    ['ask', L('Money needed', 'التمويل المطلوب'), L('How much do you need, what is it for, and how will it be paid back?', 'كم تحتاج ولأي غرض وكيف سيُسدد؟'), L('Example: 150,000 for a freezer and a vehicle, repaid over 24 months from profit.', 'مثال: 150,000 لمجمد وسيارة، تُسدد على 24 شهرًا من الأرباح.')]
  ];
  const written = (state, k) => String((state.plan || {})[k] || '').trim().length >= 20;
  const progress = state => { const all = SECTIONS(); return { done: all.filter(s => written(state, s[0])).length, of: all.length }; };

  // ---------------------------------------------------------------- scenarios
  const SCEN = { low: { volume: -20, price: 0, direct: 5, running: 5, late: 15 }, high: { volume: 15, price: 0, direct: 0, running: 0, late: 0 } };
  const LIMIT = { volume: [-90, 300], price: [-90, 300], direct: [-90, 300], running: [-90, 300], late: [-120, 365] };
  const scenIn = (state, w) => { const s = (state.scen || {})[w] || {}, o = {}; Object.keys(SCEN[w]).forEach(k => { const v = s[k]; o[k] = Math.max(LIMIT[k][0], Math.min(LIMIT[k][1], v === undefined ? SCEN[w][k] : num(v))); }); return o; };
  function scenarios(state, res) {
    const one = r => {
      const V = r.V, idx = []; for (let i = r.H; i < r.N; i++) idx.push(i);
      const cash = idx.map(i => V.cash[i] + V.mktSec[i] + V.excessSec[i] - V.fundingGap[i]), low = Math.min.apply(null, cash);
      return { sales: idx.map(i => V.sales[i]), profit: idx.map(i => V.npaui[i]), cash, low, lowYear: r.years[r.H + cash.indexOf(low)], value: r.dcf.bridge.equity };
    };
    const run = w => { const x = scenIn(state, w); return one(root.SV.run(root.SVGrow.withIdeas(state, res, { volume: x.volume, price: x.price, cogs: -x.direct, costs: -x.running, collect: -x.late }))); };
    return { low: run('low'), base: one(res), high: run('high') };
  }

  root.SVPlan = { QUESTIONS, PROOF, EXAMPLE, judge, toModel, SECTIONS, written, progress, SCEN, scenIn, scenarios };
})(typeof window !== 'undefined' ? window : globalThis);
