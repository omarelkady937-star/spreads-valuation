/* Risk identifier. Finds the company's risks automatically from three sources:
   1. its numbers (cash shortfall, leverage, interest cover, covenants, liquidity, working capital, margins, losses,
      growth vs history, capex, valuation),
   2. its industry (typical risks of that kind of business, scored using the numbers where possible),
   3. its size (micro / small / medium / large, from revenue or set by the user).
   Each risk gets a likelihood and an impact (1–5) and suggested ways to AVOID, TRANSFER and HEDGE it.
   The user can re-score a risk, type their own avoid / transfer / hedge plan, hide a risk, or add their own risks.
   Saved in state.riskResp[key] (for found risks) and state.risks (the user's own). */
(function (root) {
  'use strict';
  const L = (en, ar) => (root.SVI18n ? root.SVI18n.L(en, ar) : en);
  const clamp = v => Math.max(1, Math.min(5, Math.round(v)));
  const pct = v => (isFinite(v) ? (v * 100).toFixed(1) + '%' : 'n/a');
  const num = v => (isFinite(v) ? Math.round(v).toLocaleString('en-US') : 'n/a');
  const fin = v => isFinite(v);
  const max = a => { const f = a.filter(fin); return f.length ? Math.max.apply(null, f) : NaN; };
  const min = a => { const f = a.filter(fin); return f.length ? Math.min.apply(null, f) : NaN; };

  // ------------------------------------------------------------------ lists
  const INDUSTRIES = () => [
    ['', L('Choose the industry…', 'اختر النشاط…')],
    ['manufacturing', L('Manufacturing', 'صناعة وتصنيع')],
    ['trading', L('Trading & distribution', 'تجارة وتوزيع')],
    ['retail', L('Retail', 'تجزئة')],
    ['services', L('Services', 'خدمات')],
    ['construction', L('Construction & real estate', 'مقاولات وعقارات')],
    ['tech', L('Technology & software', 'تكنولوجيا وبرمجيات')],
    ['food', L('Food & agriculture', 'أغذية وزراعة')],
    ['energy', L('Energy, oil & chemicals', 'طاقة وبترول وكيماويات')],
    ['health', L('Healthcare & pharmaceuticals', 'رعاية صحية وأدوية')],
    ['transport', L('Transport & logistics', 'نقل وخدمات لوجستية')],
    ['other', L('Other', 'أخرى')]
  ];
  const SIZES = () => [
    ['auto', L('Automatic (from revenue)', 'تلقائي (من الإيرادات)')],
    ['micro', L('Micro', 'متناهية الصغر')], ['small', L('Small', 'صغيرة')], ['medium', L('Medium', 'متوسطة')], ['large', L('Large', 'كبيرة')]
  ];
  const CATS = () => ({
    liquidity: L('Liquidity & funding', 'السيولة والتمويل'), financial: L('Financial', 'مالية'), market: L('Market & prices', 'السوق والأسعار'),
    credit: L('Customer credit', 'ائتمان العملاء'), operational: L('Operational', 'تشغيلية'), strategic: L('Strategic', 'استراتيجية'),
    compliance: L('Legal & compliance', 'قانونية وامتثال'), hazard: L('Damage & accidents', 'أضرار وحوادث')
  });
  const LIKE = () => [L('Rare', 'نادر'), L('Unlikely', 'غير مرجح'), L('Possible', 'محتمل'), L('Likely', 'مرجح'), L('Almost certain', 'شبه مؤكد')];
  const IMPACT = () => [L('Minor', 'طفيف'), L('Moderate', 'متوسط'), L('Significant', 'كبير'), L('Major', 'جسيم'), L('Severe', 'حاد')];
  function level(score) {
    if (score >= 16) return { k: 'crit', t: L('Critical', 'حرج') };
    if (score >= 10) return { k: 'high', t: L('High', 'مرتفع') };
    if (score >= 5) return { k: 'med', t: L('Medium', 'متوسط') };
    return { k: 'low', t: L('Low', 'منخفض') };
  }

  // ------------------------------------------------------------------ size
  /** Size from the last actual year's revenue in full currency units (Egyptian SME law thresholds for EGP, EU thresholds otherwise). */
  function sizeOf(state, res) {
    const u = String(state.meta.units || '').toLowerCase();
    const scale = /000/.test(u) ? 1e3 : /\b(m|mn|mm|million|millions)\b/.test(u) ? 1e6 : /\b(bn|billion)\b/.test(u) ? 1e9 : 1;
    const rev = Math.abs(res.V.sales[res.H - 1] || 0) * scale;
    const egp = /^(le|egp|e£|ج\.?م|جنيه)/i.test(String(state.meta.currency || '').trim());
    const t = egp ? [1e6, 50e6, 200e6] : [2e6, 10e6, 50e6];
    const auto = rev < t[0] ? 'micro' : rev < t[1] ? 'small' : rev < t[2] ? 'medium' : 'large';
    const chosen = state.meta.size && state.meta.size !== 'auto' ? state.meta.size : auto;
    return { key: chosen, auto, isAuto: !state.meta.size || state.meta.size === 'auto', revenue: rev };
  }
  const SIZE_NAME = k => (SIZES().find(s => s[0] === k) || ['', k])[1];
  const IND_NAME = k => (INDUSTRIES().find(s => s[0] === k) || ['', k])[1];

  // ------------------------------------------------------------------ typical risks by industry and size
  // [key, category, title, why, likelihood, impact, avoid, transfer, hedge]; likelihood/impact may be functions of the numbers (m)
  function industryRisks(ind, m) {
    const fx = (why) => ['fx', 'market', L('Currency (FX) movements', 'تقلبات أسعار الصرف'), why,
      m.egp ? 4 : 3, m.cogsPct > 0.6 ? 4 : 3,
      L('Buy locally where quality allows; price export or import contracts in your own currency.', 'الشراء محليًا متى سمحت الجودة؛ وتسعير عقود الاستيراد أو التصدير بعملتك المحلية.'),
      L('Pass FX changes to customers through price-adjustment clauses; ask suppliers to carry the currency risk.', 'تحميل تغيرات سعر الصرف على العملاء عبر بنود تعديل الأسعار؛ ومطالبة الموردين بتحمل مخاطر العملة.'),
      L('Use forward contracts with the bank for known import payments; keep foreign-currency revenue or deposits to match foreign costs.', 'استخدام عقود العملة الآجلة مع البنك لمدفوعات الاستيراد المعروفة؛ والاحتفاظ بإيرادات أو ودائع بالعملة الأجنبية لمقابلة التكاليف الأجنبية.')];
    const commodity = (what) => ['commodity', 'market', L('Raw material and input prices', 'أسعار الخامات ومستلزمات الإنتاج'),
      L('Cost of sales is ' + pct(m.cogsPct) + ' of revenue, so a rise in ' + what + ' prices hits margins quickly.', 'تمثل تكلفة المبيعات ' + pct(m.cogsPct) + ' من الإيرادات، لذا يؤثر ارتفاع أسعار ' + what + ' سريعًا على الهوامش.'),
      3, m.cogsPct > 0.7 ? 5 : m.cogsPct > 0.5 ? 4 : 3,
      L('Redesign products or recipes to use less of the volatile input; drop products whose margins cannot absorb price rises.', 'إعادة تصميم المنتجات لتقليل استخدام المدخلات متقلبة الأسعار؛ والتوقف عن المنتجات التي لا تتحمل هوامشها ارتفاع الأسعار.'),
      L('Sign fixed-price or index-linked supply contracts; add price-escalation clauses to customer contracts.', 'توقيع عقود توريد بأسعار ثابتة أو مرتبطة بمؤشر؛ وإضافة بنود تعديل الأسعار إلى عقود العملاء.'),
      L('Buy forward or use commodity futures/swaps for the main inputs; hold strategic stock when prices are low.', 'الشراء الآجل أو استخدام العقود المستقبلية/المبادلات للسلع الرئيسية؛ والاحتفاظ بمخزون استراتيجي عند انخفاض الأسعار.')];
    const custCredit = ['customer-credit', 'credit', L('Customers paying late or not at all', 'تأخر العملاء في السداد أو تعثرهم'),
      L('Customers take about ' + num(m.arDays) + ' days to pay.', 'يستغرق العملاء نحو ' + num(m.arDays) + ' يومًا للسداد.'), m.arDays > 90 ? 4 : 3, 3,
      L('Check new customers before giving credit; ask for advance payments from weak customers.', 'التحقق من الملاءة قبل منح الائتمان للعملاء الجدد؛ وطلب دفعات مقدمة من العملاء الأضعف.'),
      L('Use credit insurance or factoring (sell receivables to a bank or factor).', 'استخدام تأمين الائتمان أو التخصيم (بيع المستحقات لبنك أو شركة تخصيم).'),
      L('Ask for letters of credit, bank guarantees or post-dated cheques; set credit limits per customer.', 'طلب اعتمادات مستندية أو خطابات ضمان أو شيكات آجلة؛ ووضع حد ائتماني لكل عميل.')];
    const breakdown = ['breakdown', 'operational', L('Production stoppage or machine breakdown', 'توقف الإنتاج أو أعطال الآلات'),
      L('Net plant of ' + num(m.netPPE) + ' supports production; a long stoppage cuts revenue while costs continue.', 'تدعم الأصول الثابتة بقيمة ' + num(m.netPPE) + ' الإنتاج؛ والتوقف الطويل يقلل الإيرادات بينما تستمر التكاليف.'), 2, 4,
      L('Preventive maintenance plan; replace old equipment before it fails.', 'خطة صيانة وقائية؛ واستبدال المعدات القديمة قبل تعطلها.'),
      L('Machinery breakdown and business-interruption insurance.', 'تأمين أعطال الآلات وتأمين توقف الأعمال.'),
      L('Keep critical spare parts and a backup supplier or toll manufacturer.', 'الاحتفاظ بقطع غيار حرجة ومورد بديل أو تصنيع لدى الغير.')];
    const inventory = ['stock', 'operational', L('Unsold or obsolete stock', 'مخزون راكد أو متقادم'),
      L('Stock covers about ' + num(m.invDays) + ' days of cost of sales.', 'يغطي المخزون نحو ' + num(m.invDays) + ' يومًا من تكلفة المبيعات.'), m.invDays > 120 ? 4 : 3, 3,
      L('Order closer to demand; stop slow-moving items.', 'الشراء بما يقارب الطلب الفعلي؛ ووقف الأصناف بطيئة الحركة.'),
      L('Agree buy-back or consignment terms with suppliers.', 'الاتفاق مع الموردين على إعادة الشراء أو البيع بالأمانة.'),
      L('Insure stock; run regular stock counts and clearance sales.', 'التأمين على المخزون؛ وإجراء جرد دوري وتخفيضات للتصفية.')];
    const supplier = ['supplier', 'operational', L('Dependence on a few suppliers or an agency', 'الاعتماد على عدد محدود من الموردين أو توكيل واحد'),
      L('Trading businesses often rely on one principal or a few suppliers.', 'تعتمد الشركات التجارية غالبًا على مورد رئيسي أو موردين قليلين.'), 3, 4,
      L('Add second suppliers or brands for the main product lines.', 'إضافة موردين أو علامات بديلة لخطوط المنتجات الرئيسية.'),
      L('Long-term agency or supply contracts with notice periods and compensation.', 'عقود توكيل أو توريد طويلة الأجل بفترات إخطار وتعويضات.'),
      L('Keep safety stock of critical items.', 'الاحتفاظ بمخزون أمان للأصناف الحرجة.')];
    const people = ['people', 'operational', L('Losing key staff', 'فقدان الكفاءات الرئيسية'),
      L('Know-how sits with a few people.', 'تتركز الخبرات لدى عدد قليل من الأشخاص.'), 3, 3,
      L('Document processes; train deputies for every key role.', 'توثيق الإجراءات؛ وتدريب بدلاء لكل دور رئيسي.'),
      L('Key-person insurance; use contractors or outsourcing for specialist work.', 'التأمين على الأشخاص الرئيسيين؛ والاستعانة بمتعاقدين أو مصادر خارجية للأعمال المتخصصة.'),
      L('Retention bonuses and long-term incentives; notice and non-compete clauses.', 'مكافآت استبقاء وحوافز طويلة الأجل؛ وبنود الإخطار وعدم المنافسة.')];
    const demand = ['demand', 'strategic', L('Fall in customer demand', 'تراجع طلب العملاء'),
      L('The plan expects revenue to grow ' + pct(m.cagr) + ' a year.', 'تفترض الخطة نمو الإيرادات بنسبة ' + pct(m.cagr) + ' سنويًا.'), 3, 4,
      L('Spread sales across more customers, products and regions.', 'توزيع المبيعات على عملاء ومنتجات ومناطق أكثر.'),
      L('Long-term or minimum-volume contracts with main customers.', 'عقود طويلة الأجل أو بحد أدنى للكميات مع العملاء الرئيسيين.'),
      L('Keep costs flexible (outsourcing, variable pay) so they fall with sales.', 'إبقاء التكاليف مرنة (الإسناد للغير، الأجور المتغيرة) لتنخفض مع المبيعات.')];
    const cyber = ['cyber', 'operational', L('Cyber attack or data loss', 'الهجمات الإلكترونية أو فقدان البيانات'),
      L('Systems and customer data are critical to the business.', 'الأنظمة وبيانات العملاء أساسية للنشاط.'), 3, 4,
      L('Patch systems, use strong passwords and two-step login; limit who can access data.', 'تحديث الأنظمة واستخدام كلمات مرور قوية والدخول بخطوتين؛ وتقييد صلاحيات الوصول للبيانات.'),
      L('Cyber insurance; contracts that make cloud providers responsible for their failures.', 'تأمين المخاطر الإلكترونية؛ وعقود تحمّل مزودي الخدمات السحابية مسؤولية أعطالهم.'),
      L('Daily off-site backups and a tested recovery plan.', 'نسخ احتياطية يومية خارج الموقع وخطة استعادة مُختبرة.')];
    const safety = ['safety', 'hazard', L('Accidents, fire or damage to assets', 'الحوادث أو الحريق أو تلف الأصول'),
      L('Physical assets and people are exposed to accidents.', 'الأصول المادية والعاملون معرضون للحوادث.'), 2, 4,
      L('Safety training, fire systems and regular inspections.', 'تدريب على السلامة وأنظمة إطفاء وتفتيش دوري.'),
      L('Property, all-risk and employer’s liability insurance.', 'تأمين الممتلكات وجميع الأخطار والمسؤولية تجاه العاملين.'),
      L('Emergency plan and a backup site for critical operations.', 'خطة طوارئ وموقع بديل للعمليات الحرجة.')];

    const lib = {
      manufacturing: [commodity(L('raw material', 'الخامات')), fx(L('Imported machinery, spare parts and raw materials are priced in foreign currency.', 'الآلات وقطع الغيار والخامات المستوردة مسعّرة بعملة أجنبية.')), breakdown,
        ['energy', 'market', L('Energy and utility costs', 'تكاليف الطاقة والمرافق'), L('Factories use a lot of power, gas and fuel.', 'تستهلك المصانع كميات كبيرة من الكهرباء والغاز والوقود.'), 4, 3,
          L('Invest in energy-efficient equipment and solar where it pays back.', 'الاستثمار في معدات موفرة للطاقة والطاقة الشمسية متى كانت مجدية.'),
          L('Pass energy increases to customers through pricing clauses.', 'تحميل زيادات الطاقة على العملاء عبر بنود التسعير.'),
          L('Fixed-price energy contracts; on-site generation as a backup.', 'عقود طاقة بأسعار ثابتة؛ وتوليد ذاتي كاحتياطي.')], safety],
      trading: [fx(L('Goods are imported and priced in foreign currency.', 'البضائع مستوردة ومسعّرة بعملة أجنبية.')), custCredit, inventory, supplier],
      retail: [demand, inventory, ['rent', 'financial', L('Rent and store cost increases', 'زيادة الإيجارات وتكاليف الفروع'), L('Store rents are a large fixed cost.', 'إيجارات الفروع تكلفة ثابتة كبيرة.'), 3, 3,
          L('Close or move loss-making stores; grow online sales.', 'إغلاق أو نقل الفروع الخاسرة؛ وتنمية المبيعات الإلكترونية.'),
          L('Turnover-based or capped rent clauses in leases.', 'بنود إيجار مرتبطة بالمبيعات أو بسقف للزيادة.'),
          L('Long leases at fixed rates for the best locations.', 'عقود إيجار طويلة بأسعار ثابتة لأفضل المواقع.')],
        ['shrinkage', 'operational', L('Theft and stock loss', 'السرقة وفقد المخزون'), L('Retail stock is exposed to theft and damage.', 'مخزون التجزئة معرض للسرقة والتلف.'), 3, 2,
          L('Cameras, tagging and stock controls.', 'كاميرات وعلامات أمان وضوابط للمخزون.'), L('Theft and fidelity insurance.', 'تأمين السرقة وخيانة الأمانة.'), L('Frequent cycle counts and staff accountability.', 'جرد دوري متكرر ومساءلة العاملين.')], fx(L('Many retail goods are imported.', 'كثير من سلع التجزئة مستوردة.'))],
      services: [people, ['concentration', 'strategic', L('Dependence on a few big customers', 'الاعتماد على عدد قليل من كبار العملاء'), L('Service firms often earn most of their revenue from a few clients.', 'تحقق شركات الخدمات غالبًا معظم إيراداتها من عدد قليل من العملاء.'), 3, 4,
          L('Win more clients so no client is over 20% of revenue.', 'كسب عملاء جدد بحيث لا يتجاوز أي عميل 20% من الإيرادات.'),
          L('Multi-year contracts with termination fees.', 'عقود متعددة السنوات مع رسوم إنهاء.'),
          L('Keep a cash reserve covering several months of fixed costs.', 'الاحتفاظ باحتياطي نقدي يغطي تكاليف ثابتة لعدة أشهر.')], custCredit, cyber],
      construction: [['overrun', 'operational', L('Project cost overruns', 'تجاوز تكاليف المشروعات'), L('Material and labour prices can rise after a fixed-price contract is signed.', 'قد ترتفع أسعار المواد والعمالة بعد توقيع عقد بسعر ثابت.'), 4, 4,
          L('Bid only on projects you can price well; include contingency in every bid.', 'التقدم فقط للمشروعات التي يمكن تسعيرها جيدًا؛ وإضافة احتياطي طوارئ في كل عطاء.'),
          L('Price-escalation clauses; subcontract parts at fixed prices.', 'بنود تعديل الأسعار؛ وإسناد أجزاء لمقاولين من الباطن بأسعار ثابتة.'),
          L('Lock material prices with suppliers when you win the contract.', 'تثبيت أسعار المواد مع الموردين فور الترسية.')],
        ['delay', 'operational', L('Delays and contract penalties', 'التأخير وغرامات العقود'), L('Late completion triggers penalties and ties up cash.', 'يؤدي التأخر في التسليم إلى غرامات وتجميد النقد.'), 3, 4,
          L('Realistic schedules; do not take on more projects than your team can run.', 'جداول زمنية واقعية؛ وعدم تحمل مشروعات تفوق قدرة فريقك.'),
          L('Pass penalties back to subcontractors; contractor’s all-risk insurance.', 'تحميل الغرامات على مقاولي الباطن؛ وتأمين جميع أخطار المقاول.'),
          L('Performance bonds from subcontractors; cap penalties in the contract.', 'خطابات ضمان حسن تنفيذ من مقاولي الباطن؛ ووضع سقف للغرامات في العقد.')], custCredit, safety],
      tech: [['techchange', 'strategic', L('Technology changes making the product outdated', 'تقادم المنتج بسبب التغير التقني'), L('Software and tech products age fast.', 'منتجات البرمجيات والتقنية تتقادم بسرعة.'), 3, 4,
          L('Keep investing in product development; listen to customers.', 'الاستمرار في تطوير المنتج؛ والاستماع للعملاء.'),
          L('Partner with platforms instead of building everything yourself.', 'الشراكة مع منصات بدلًا من بناء كل شيء بنفسك.'),
          L('Spread revenue across several products.', 'توزيع الإيرادات على عدة منتجات.')], cyber, people],
      food: [commodity(L('crop and food commodity', 'المحاصيل والسلع الغذائية')), ['recall', 'compliance', L('Food safety and product recall', 'سلامة الغذاء وسحب المنتجات'), L('A contamination case can stop sales and damage the brand.', 'قد توقف حالة تلوث المبيعات وتضر بالعلامة التجارية.'), 2, 5,
          L('Quality and hygiene systems (ISO 22000 / HACCP); test incoming materials.', 'أنظمة الجودة والنظافة (ISO 22000 / HACCP)؛ وفحص المواد الواردة.'),
          L('Product liability and recall insurance; supplier quality guarantees.', 'تأمين المسؤولية عن المنتج وسحبه؛ وضمانات الجودة من الموردين.'),
          L('Batch tracking so a recall is limited to affected lots.', 'تتبع التشغيلات لحصر السحب في الدفعات المتأثرة.')],
        ['weather', 'hazard', L('Weather and harvest risk', 'مخاطر الطقس والمحاصيل'), L('Supply and prices depend on harvests.', 'يعتمد التوريد والأسعار على المحاصيل.'), 3, 3,
          L('Source from several regions.', 'التوريد من عدة مناطق.'), L('Crop and weather insurance.', 'تأمين المحاصيل والطقس.'), L('Contract farming with agreed prices and volumes.', 'الزراعة التعاقدية بأسعار وكميات متفق عليها.')], fx(L('Many food inputs are imported.', 'كثير من مدخلات الغذاء مستوردة.'))],
      energy: [commodity(L('oil, gas and chemical', 'البترول والغاز والكيماويات')), ['environment', 'compliance', L('Environmental and licensing rules', 'القواعد البيئية والتراخيص'), L('Stricter rules can force costly upgrades or stop operations.', 'قد تفرض القواعد الأشد تحديثات مكلفة أو توقف التشغيل.'), 3, 4,
          L('Meet standards ahead of deadlines; reduce emissions and waste.', 'الالتزام بالمعايير قبل المواعيد؛ وتقليل الانبعاثات والمخلفات.'),
          L('Environmental liability insurance.', 'تأمين المسؤولية البيئية.'), L('Budget a reserve for compliance upgrades.', 'تخصيص احتياطي لتحديثات الامتثال.')], safety, fx(L('Prices and equipment are linked to the dollar.', 'الأسعار والمعدات مرتبطة بالدولار.'))],
      health: [['regulatory', 'compliance', L('Regulatory approvals and price controls', 'الموافقات التنظيمية والتسعير الجبري'), L('Products need approvals and prices may be fixed by the regulator.', 'تحتاج المنتجات إلى موافقات وقد تحدد الجهات الرقابية أسعارها.'), 4, 4,
          L('Plan approvals early; keep a mix of priced and free-priced products.', 'التخطيط المبكر للموافقات؛ والتنويع بين منتجات مسعّرة جبريًا وحرة التسعير.'),
          L('Licensing or distribution partners who handle registration.', 'شركاء ترخيص أو توزيع يتولون التسجيل.'), L('Diversify the product portfolio.', 'تنويع محفظة المنتجات.')],
        ['liability', 'compliance', L('Product liability', 'المسؤولية عن المنتج'), L('Patient harm can lead to claims and recalls.', 'قد يؤدي الضرر بالمرضى إلى مطالبات وسحب منتجات.'), 2, 5,
          L('Quality systems and pharmacovigilance.', 'أنظمة الجودة واليقظة الدوائية.'), L('Product and professional liability insurance.', 'تأمين المسؤولية عن المنتج والمسؤولية المهنية.'), L('Supplier indemnities in contracts.', 'تعويضات من الموردين في العقود.')], fx(L('Active ingredients and devices are mostly imported.', 'المواد الفعالة والأجهزة مستوردة في الغالب.'))],
      transport: [['fuel', 'market', L('Fuel prices', 'أسعار الوقود'), L('Fuel is one of the largest costs.', 'الوقود من أكبر بنود التكلفة.'), 4, 4,
          L('Fuel-efficient fleet and route planning.', 'أسطول موفر للوقود وتخطيط المسارات.'), L('Fuel surcharges in customer contracts.', 'رسوم وقود إضافية في عقود العملاء.'), L('Fixed-price fuel agreements or fuel swaps.', 'اتفاقيات وقود بأسعار ثابتة أو مبادلات الوقود.')],
        ['fleet', 'hazard', L('Accidents and fleet damage', 'الحوادث وتلف الأسطول'), L('Vehicles and cargo are exposed to accidents and theft.', 'المركبات والبضائع معرضة للحوادث والسرقة.'), 3, 4,
          L('Driver training and vehicle maintenance.', 'تدريب السائقين وصيانة المركبات.'), L('Fleet, cargo and third-party insurance.', 'تأمين الأسطول والبضائع والغير.'), L('Tracking systems and spare vehicles.', 'أنظمة تتبع ومركبات احتياطية.')], fx(L('Vehicles and spare parts are imported.', 'المركبات وقطع الغيار مستوردة.'))],
      other: [demand, fx(L('Some costs or equipment may be priced in foreign currency.', 'قد تكون بعض التكاليف أو المعدات مسعّرة بعملة أجنبية.')), people]
    };
    return (lib[ind] || []).map(r => r.concat('ind'));
  }

  function sizeRisks(size) {
    const keyPerson = ['owner', 'operational', L('Dependence on the owner or a few key people', 'الاعتماد على المالك أو أشخاص قليلين'),
      L('In smaller companies decisions, customers and know-how often sit with the owner.', 'في الشركات الأصغر تتركز القرارات والعملاء والخبرة غالبًا لدى المالك.'), 4, 4,
      L('Delegate and document; build a second management layer.', 'التفويض والتوثيق؛ وبناء صف ثانٍ من الإدارة.'),
      L('Key-person life and disability insurance.', 'تأمين الحياة والعجز للأشخاص الرئيسيين.'),
      L('Succession plan and shared customer relationships.', 'خطة تعاقب وتوزيع العلاقات مع العملاء.')];
    const access = ['finance-access', 'liquidity', L('Limited access to bank finance', 'صعوبة الحصول على التمويل البنكي'),
      L('Smaller companies get less credit and need more collateral.', 'تحصل الشركات الأصغر على ائتمان أقل وتحتاج ضمانات أكبر.'), 4, 3,
      L('Keep growth within what cash flow can fund.', 'إبقاء النمو في حدود ما يموله التدفق النقدي.'),
      L('Use leasing, supplier credit or SME finance programmes.', 'استخدام التأجير التمويلي أو ائتمان الموردين أو مبادرات تمويل المشروعات الصغيرة.'),
      L('Arrange a committed credit line before you need it.', 'ترتيب حد ائتماني ملتزم قبل الحاجة إليه.')];
    const controls = ['controls', 'operational', L('Weak internal controls and records', 'ضعف الرقابة الداخلية والسجلات'),
      L('Few staff means fewer checks on cash, stock and payments.', 'قلة العاملين تعني رقابة أقل على النقد والمخزون والمدفوعات.'), 3, 3,
      L('Separate who orders, who approves and who pays; use accounting software.', 'الفصل بين من يطلب ومن يعتمد ومن يدفع؛ واستخدام برنامج محاسبي.'),
      L('Fidelity insurance; outsource bookkeeping to an accounting firm.', 'تأمين خيانة الأمانة؛ وإسناد مسك الدفاتر لمكتب محاسبة.'),
      L('Monthly bank reconciliations and stock counts.', 'مطابقات بنكية وجرد مخزون شهري.')];
    const growth = ['growth-mgmt', 'strategic', L('Growing faster than systems and people', 'النمو أسرع من الأنظمة والكوادر'),
      L('Medium companies often outgrow their systems, controls and team.', 'كثيرًا ما تتجاوز الشركات المتوسطة قدرة أنظمتها ورقابتها وفريقها.'), 3, 3,
      L('Phase expansion; upgrade ERP and reporting before the next growth step.', 'التوسع على مراحل؛ وتحديث نظام ERP والتقارير قبل خطوة النمو التالية.'),
      L('Outsource non-core activities.', 'إسناد الأنشطة غير الأساسية للغير.'),
      L('Hire key managers ahead of growth.', 'تعيين المديرين الرئيسيين قبل النمو.')];
    const compliance = ['compliance', 'compliance', L('Tax, regulatory and governance compliance', 'الامتثال الضريبي والتنظيمي والحوكمة'),
      L('Larger companies face more audits, reporting duties and regulators.', 'تواجه الشركات الأكبر فحوصًا ومتطلبات إفصاح وجهات رقابية أكثر.'), 3, 4,
      L('Compliance officer and calendar of filing deadlines; tax reviews before filing.', 'مسؤول امتثال وجدول لمواعيد الإقرارات؛ ومراجعة ضريبية قبل التقديم.'),
      L('Directors’ and officers’ liability insurance; external tax advisers.', 'تأمين مسؤولية أعضاء مجلس الإدارة والمديرين؛ ومستشارون ضريبيون خارجيون.'),
      L('Provisions for disputed taxes; clear group policies.', 'مخصصات للضرائب محل النزاع؛ وسياسات واضحة على مستوى المجموعة.')];
    const map = { micro: [keyPerson, access, controls], small: [keyPerson, access, controls], medium: [growth, access], large: [compliance] };
    return (map[size] || []).map(r => r.concat('size'));
  }

  // ------------------------------------------------------------------ risks from the numbers
  function numberRisks(state, res) {
    const V = res.V, R = res.ratios, H = res.H, N = res.N, d = res.dcf, y = res.years, cf = res.cf;
    const P = []; for (let i = H; i < N; i++) P.push(i);
    const at = (arr, i) => arr[i];
    const out = [];
    const add = (key, cat, title, why, like, impact, avoid, transfer, hedge) => out.push([key, cat, title, why, clamp(like), clamp(impact), avoid, transfer, hedge, 'num']);
    const rev = V.sales[H - 1] || 1;

    // 1. cash shortfall
    const gaps = P.map(i => V.fundingGap[i]), peak = max(gaps);
    if (peak > 0.5) {
      const yr = y[P[gaps.indexOf(peak)]], share = peak / rev;
      add('n-gap', 'liquidity', L('Cash shortfall in the plan', 'عجز نقدي في الخطة'),
        L('The plan runs short of cash: financing needed peaks at ' + num(peak) + ' in ' + yr + ' (' + pct(share) + ' of last year’s revenue).', 'تعاني الخطة من عجز نقدي: يبلغ التمويل المطلوب ذروته عند ' + num(peak) + ' في ' + yr + ' (' + pct(share) + ' من إيرادات السنة الأخيرة).'),
        4, share > 0.2 ? 5 : share > 0.1 ? 4 : 3,
        L('Phase or delay capex; cut dividends until the plan is self-funding.', 'تقسيط أو تأجيل الاستثمارات الرأسمالية؛ وخفض التوزيعات حتى تصبح الخطة ممولة ذاتيًا.'),
        L('Arrange a committed loan or credit line now; use leasing or supplier credit for equipment.', 'ترتيب قرض أو حد ائتماني ملتزم الآن؛ واستخدام التأجير التمويلي أو ائتمان الموردين للمعدات.'),
        L('Keep a minimum cash buffer; collect from customers faster.', 'الاحتفاظ بحد أدنى من النقدية؛ وتسريع التحصيل من العملاء.'));
    }
    // 2. leverage and interest rates
    const nde = max(P.map(i => R.netDebtEbitda[i]));
    const debt = max(P.map(i => V.debtCurrent[i] + V.debtNonCurrent[i] + V.fundingGap[i]));
    if (fin(nde) && nde > 2) add('n-leverage', 'financial', L('High debt compared with earnings', 'ارتفاع الدين مقارنة بالأرباح'),
      L('Net debt reaches ' + nde.toFixed(1) + 'x EBITDA in the forecast.', 'يصل صافي الدين إلى ' + nde.toFixed(1) + ' ضعف EBITDA في التوقعات.'), nde > 4 ? 5 : nde > 3 ? 4 : 3, nde > 4 ? 5 : 4,
      L('Borrow less: fund part of growth with equity or retained profit.', 'الاقتراض أقل: تمويل جزء من النمو بحقوق الملكية أو الأرباح المحتجزة.'),
      L('Bring in an equity partner or sell non-core assets.', 'إدخال شريك بحقوق ملكية أو بيع أصول غير أساسية.'),
      L('Keep a debt / EBITDA ceiling and repay early when cash allows.', 'وضع سقف لنسبة الدين إلى EBITDA والسداد المبكر متى سمحت السيولة.'));
    const intCost = max(P.map(i => -V.interest[i]));
    if (debt > 0.5 && intCost > 0.5) {
      const ebitda = V.ebit[H] - V.depOpex[H] - V.otherAmort[H];
      const share = ebitda > 0 ? intCost / ebitda : 1;
      add('n-rates', 'financial', L('Interest-rate rises', 'ارتفاع أسعار الفائدة'),
        L('Borrowings up to ' + num(debt) + ' with interest of up to ' + num(intCost) + ' a year; most bank loans have variable rates.', 'قروض تصل إلى ' + num(debt) + ' بفوائد تصل إلى ' + num(intCost) + ' سنويًا؛ ومعظم القروض البنكية بفائدة متغيرة.'),
        state.meta && /^(le|egp)/i.test(state.meta.currency || '') ? 4 : 3, share > 0.4 ? 5 : share > 0.2 ? 4 : share > 0.1 ? 3 : 2,
        L('Reduce debt; avoid short-term loans for long-term assets.', 'تقليل الديون؛ وتجنب القروض قصيرة الأجل لتمويل أصول طويلة الأجل.'),
        L('Negotiate fixed-rate loans or use subsidised programmes.', 'التفاوض على قروض بفائدة ثابتة أو الاستفادة من المبادرات المدعومة.'),
        L('Interest-rate swap or cap on the main loans.', 'مبادلة أسعار الفائدة أو وضع سقف لها على القروض الرئيسية.'));
    }
    // 3. interest cover
    const ic = min(P.map(i => R.icEbitda[i]));
    if (fin(ic) && ic < 3 && intCost > 0.5) add('n-cover', 'financial', L('Thin interest cover', 'ضعف تغطية الفوائد'),
      L('EBITDA covers interest only ' + ic.toFixed(1) + ' times in the weakest forecast year.', 'يغطي EBITDA الفوائد ' + ic.toFixed(1) + ' مرة فقط في أضعف سنة متوقعة.'), ic < 1.5 ? 5 : 4, 4,
      L('Do not add new debt until cover is above 3x.', 'عدم الاقتراض مجددًا حتى تتجاوز التغطية 3 مرات.'),
      L('Refinance at lower rates or longer terms.', 'إعادة التمويل بفائدة أقل أو آجال أطول.'),
      L('Fix the rate on part of the debt; build a cash reserve for interest.', 'تثبيت الفائدة على جزء من الدين؛ وتكوين احتياطي نقدي لسداد الفوائد.'));
    // 4. covenants
    const failed = res.covenants.filter(c => P.some(i => c.results[i] === false));
    if (failed.length) add('n-covenant', 'financial', L('Loan covenant breach', 'مخالفة شروط القروض'),
      L('These loan conditions fail in at least one forecast year: ', 'لا تتحقق شروط القروض التالية في سنة متوقعة واحدة على الأقل: ') + failed.map(c => (root.SVI18n ? root.SVI18n.t(c.label) : c.label)).join(', ') + '.', 5, 4,
      L('Change the plan (less debt, lower dividends) so the tests pass.', 'تعديل الخطة (دين أقل، توزيعات أقل) حتى تتحقق الشروط.'),
      L('Renegotiate covenant levels with the bank before signing.', 'إعادة التفاوض مع البنك على مستويات الشروط قبل التوقيع.'),
      L('Monitor covenants monthly and keep headroom of at least 20%.', 'متابعة الشروط شهريًا والاحتفاظ بهامش أمان 20% على الأقل.'));
    // 5. liquidity
    const cr = min(P.map(i => R.current[i]));
    if (fin(cr) && cr < 1.2) add('n-liquidity', 'liquidity', L('Short-term obligations not well covered', 'ضعف تغطية الالتزامات قصيرة الأجل'),
      L('The current ratio falls to ' + cr.toFixed(2) + 'x.', 'تنخفض نسبة التداول إلى ' + cr.toFixed(2) + ' مرة.'), cr < 1 ? 4 : 3, cr < 1 ? 4 : 3,
      L('Fund long-term assets with long-term money, not short-term loans.', 'تمويل الأصول طويلة الأجل بأموال طويلة الأجل لا بقروض قصيرة الأجل.'),
      L('Convert short-term debt into medium-term loans.', 'تحويل الديون قصيرة الأجل إلى قروض متوسطة الأجل.'),
      L('Unused credit line as a standby; weekly cash forecast.', 'حد ائتماني غير مستخدم كاحتياطي؛ وتوقع نقدي أسبوعي.'));
    // 6. working capital
    const ar = max(P.map(i => R.arDays[i])), ar0 = R.arDays[H - 1];
    if (fin(ar) && (ar > 90 || (fin(ar0) && ar > ar0 + 15))) add('n-receivables', 'credit', L('Slow customer collections', 'بطء تحصيل مستحقات العملاء'),
      L('Customers take up to ' + num(ar) + ' days to pay' + (fin(ar0) ? ' (last actual ' + num(ar0) + ')' : '') + '.', 'يستغرق العملاء حتى ' + num(ar) + ' يومًا للسداد' + (fin(ar0) ? ' (آخر فعلي ' + num(ar0) + ')' : '') + '.'), ar > 120 ? 4 : 3, 3,
      L('Tighter credit terms; stop supplying overdue customers.', 'تشديد شروط الائتمان؛ ووقف التوريد للعملاء المتأخرين.'),
      L('Factoring or credit insurance.', 'التخصيم أو تأمين الائتمان.'),
      L('Letters of credit, guarantees or early-payment discounts.', 'اعتمادات مستندية أو خطابات ضمان أو خصم تعجيل الدفع.'));
    const inv = max(P.map(i => R.invDays[i]));
    if (fin(inv) && inv > 120) add('n-inventory', 'operational', L('Heavy stock levels', 'ارتفاع مستويات المخزون'),
      L('Stock reaches ' + num(inv) + ' days of cost of sales, tying up cash and risking write-offs.', 'يصل المخزون إلى ' + num(inv) + ' يومًا من تكلفة المبيعات، مما يجمد النقد ويعرض للإعدام.'), 3, 3,
      L('Buy closer to demand; clear slow-moving items.', 'الشراء وفق الطلب؛ وتصفية الأصناف بطيئة الحركة.'),
      L('Consignment stock or supplier buy-back terms.', 'مخزون بالأمانة أو شروط إعادة شراء من الموردين.'),
      L('Insure stock; set reorder limits per item.', 'التأمين على المخزون؛ ووضع حدود لإعادة الطلب لكل صنف.'));
    // 7. margins and losses
    const m0 = R.ebitdaPct[H - 1], mMin = min(P.map(i => R.ebitdaPct[i]));
    if (fin(m0) && fin(mMin) && (mMin < m0 - 0.03 || mMin < 0.08)) add('n-margin', 'market', L('Shrinking profit margins', 'تآكل هوامش الربح'),
      L('The EBITDA margin falls to ' + pct(mMin) + ' (last actual ' + pct(m0) + ').', 'ينخفض هامش EBITDA إلى ' + pct(mMin) + ' (آخر فعلي ' + pct(m0) + ').'), 3, mMin < 0.05 ? 5 : 4,
      L('Drop or reprice low-margin products and customers.', 'إيقاف أو إعادة تسعير المنتجات والعملاء منخفضي الهامش.'),
      L('Price-escalation clauses; move fixed costs to variable (outsourcing).', 'بنود تعديل الأسعار؛ وتحويل التكاليف الثابتة إلى متغيرة (الإسناد للغير).'),
      L('Fix input prices with suppliers; cost-saving programme.', 'تثبيت أسعار المدخلات مع الموردين؛ وبرنامج لخفض التكاليف.'));
    const loss = P.filter(i => V.npaui[i] < -0.5);
    if (loss.length) add('n-loss', 'strategic', L('Forecast losses', 'خسائر متوقعة'),
      L('Net loss in ' + loss.map(i => y[i]).join(', ') + '.', 'صافي خسارة في ' + loss.map(i => y[i]).join('، ') + '.'), 4, 4,
      L('Restructure loss-making activities before expanding.', 'إعادة هيكلة الأنشطة الخاسرة قبل التوسع.'),
      L('Partner or outsource the weakest activities.', 'الشراكة أو إسناد الأنشطة الأضعف للغير.'),
      L('Keep enough equity and cash to absorb the losses.', 'الاحتفاظ بحقوق ملكية ونقدية كافية لامتصاص الخسائر.'));
    // 8. growth vs history
    const g0 = H > 1 && V.sales[0] > 0 ? Math.pow(V.sales[H - 1] / V.sales[0], 1 / (H - 1)) - 1 : NaN;
    const g1 = V.sales[H - 1] > 0 ? Math.pow(V.sales[N - 1] / V.sales[H - 1], 1 / res.P) - 1 : NaN;
    if (fin(g1) && g1 > 0.1 && (!fin(g0) || g1 > g0 + 0.05)) add('n-growth', 'strategic', L('Revenue growth may be optimistic', 'نمو الإيرادات قد يكون متفائلًا'),
      L('The forecast grows revenue ' + pct(g1) + ' a year' + (fin(g0) ? ' against ' + pct(g0) + ' in the actual years' : '') + '.', 'تفترض التوقعات نمو الإيرادات ' + pct(g1) + ' سنويًا' + (fin(g0) ? ' مقابل ' + pct(g0) + ' في السنوات الفعلية' : '') + '.'), 3, 4,
      L('Base the plan on signed orders and capacity; show a lower-growth case.', 'بناء الخطة على طلبيات موقعة وطاقة فعلية؛ وعرض سيناريو بنمو أقل.'),
      L('Pre-sell through long-term contracts or distributors.', 'البيع المسبق عبر عقود طويلة الأجل أو موزعين.'),
      L('Keep costs and capex flexible so they can follow actual sales.', 'إبقاء التكاليف والاستثمارات مرنة لتتبع المبيعات الفعلية.'));
    // 9. heavy capex
    const capexShare = max(P.map(i => -(cf.capex[i] + cf.chgIntang[i]) / (V.sales[i] || 1)));
    if (fin(capexShare) && capexShare > 0.15) add('n-capex', 'operational', L('Large investment projects', 'مشروعات استثمارية كبيرة'),
      L('Capex reaches ' + pct(capexShare) + ' of revenue in one year; delays or overruns would hurt cash.', 'تصل الاستثمارات الرأسمالية إلى ' + pct(capexShare) + ' من الإيرادات في سنة واحدة؛ والتأخير أو تجاوز التكلفة يضر بالسيولة.'), 3, 4,
      L('Phase the project; approve each phase on results.', 'تنفيذ المشروع على مراحل؛ واعتماد كل مرحلة بناءً على النتائج.'),
      L('Turnkey contract at a fixed price; contractor’s all-risk insurance.', 'عقد تسليم مفتاح بسعر ثابت؛ وتأمين جميع أخطار المقاول.'),
      L('Fix equipment prices and FX at order; keep a 10% contingency.', 'تثبيت أسعار المعدات والعملة عند الطلب؛ واحتياطي طوارئ 10%.'));
    // 10. valuation
    if (fin(d.tvShare) && d.tvShare > 0.75) add('n-valuation', 'strategic', L('Value depends on the distant future', 'القيمة تعتمد على المستقبل البعيد'),
      L('The terminal value is ' + pct(d.tvShare) + ' of the enterprise value.', 'تمثل القيمة النهائية ' + pct(d.tvShare) + ' من قيمة المنشأة.'), 3, 3,
      L('Do not decide on the valuation alone; check the sensitivity grid.', 'عدم الاعتماد على التقييم وحده؛ ومراجعة جدول الحساسية.'),
      L('Use earn-outs or deferred payments in a deal.', 'استخدام مدفوعات مشروطة أو مؤجلة في الصفقات.'),
      L('Use a range of values, not one number.', 'استخدام نطاق من القيم لا رقم واحد.'));
    void at;
    return out;
  }

  // ------------------------------------------------------------------ all risks
  function metrics(state, res) {
    const V = res.V, R = res.ratios, H = res.H, N = res.N, i = H - 1;
    return {
      cogsPct: V.sales[i] ? -V.cogs[i] / V.sales[i] : 0, arDays: R.arDays[i], invDays: R.invDays[i], netPPE: V.netPPE[i],
      cagr: V.sales[i] > 0 ? Math.pow(V.sales[N - 1] / V.sales[i], 1 / res.P) - 1 : NaN,
      egp: /^(le|egp|e£|ج\.?م|جنيه)/i.test(String(state.meta.currency || '').trim())
    };
  }
  /** Every risk for the model, highest score first. */
  function all(state, res) {
    const sz = sizeOf(state, res), ind = state.meta.industry || '';
    const m = metrics(state, res);
    const found = numberRisks(state, res).concat(industryRisks(ind, m), sizeRisks(sz.key));
    const seen = {};
    const resp = state.riskResp || {};
    const list = [];
    const SRC = { num: L('From your numbers', 'من أرقامك'), ind: L('Typical for ', 'شائع في ') + IND_NAME(ind), size: L('Typical for ' + String(SIZE_NAME(sz.key)).toLowerCase() + ' companies', 'شائع في الشركات ال' + SIZE_NAME(sz.key)) };
    found.forEach(r => {
      if (seen[r[0]]) return; // the same risk from two sources: keep the first (numbers win)
      seen[r[0]] = 1;
      const s = resp[r[0]] || {};
      const like = clamp(typeof r[4] === 'function' ? r[4](m) : r[4]), impact = clamp(typeof r[5] === 'function' ? r[5](m) : r[5]);
      list.push({ key: r[0], auto: true, cat: r[1], title: r[2], why: r[3], source: r[9], sourceText: SRC[r[9]],
        like: s.like || like, impact: s.impact || impact, rescored: !!(s.like || s.impact),
        sug: { avoid: r[6], transfer: r[7], hedge: r[8] }, avoid: s.avoid || '', transfer: s.transfer || '', hedge: s.hedge || '', owner: s.owner || '', off: !!s.off });
    });
    (state.risks || []).forEach(r => list.push({ key: r.id, id: r.id, auto: false, cat: r.cat || 'operational', title: r.title || '', why: '', source: 'user', sourceText: L('Added by you', 'أضفته أنت'),
      like: clamp(r.like || 3), impact: clamp(r.impact || 3), sug: { avoid: '', transfer: '', hedge: '' }, avoid: r.avoid || '', transfer: r.transfer || '', hedge: r.hedge || '', owner: r.owner || '', off: false }));
    list.forEach(r => { r.score = r.like * r.impact; r.level = level(r.score); r.handled = !!(r.avoid || r.transfer || r.hedge); });
    list.sort((a, b) => b.score - a.score || (a.source === 'num' ? -1 : 1));
    return list;
  }

  root.SVRisks = { all, level, sizeOf, INDUSTRIES, SIZES, CATS, LIKE, IMPACT, SIZE_NAME, IND_NAME };
})(typeof window !== 'undefined' ? window : globalThis);
