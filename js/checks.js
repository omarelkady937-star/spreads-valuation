/* Number checks and direct editing.
   parse()    reads what the user typed: 1,200 · (500) · 12% · 5k · 1.5m · Arabic digits. Says what is wrong instead of guessing.
   list()     looks through the whole model for figures that are probably mistakes. Each finding points at one cell and,
              when the likely intended figure is clear, offers it as a one-click fix.
   setLine()  sets any past or forecast figure directly; for a forecast year it works out the driver that produces it.
   A warning the user marks as right is remembered in state.meta.okChecks until that figure changes. */
(function (root) {
  'use strict';
  const L = (en, ar) => (root.SVI18n ? root.SVI18n.L(en, ar) : en);
  const tr = s => (root.SVI18n ? root.SVI18n.t(s) : s);
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const filled = v => v !== '' && v != null && isFinite(+v);
  const fmt = v => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const UNIT = { k: 1e3, m: 1e6, 'ألف': 1e3, 'الف': 1e3, 'مليون': 1e6 };

  function parse(text) {
    const bad = msg => ({ ok: false, value: '', msg });
    let s = String(text == null ? '' : text).trim()
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/٫/g, '.').replace(/[٬،]/g, ',').replace(/[−–]/g, '-').replace(/٪/g, '%').replace(/[\s\u2066-\u2069\u200e\u200f]/g, '');
    if (s === '' || s === '-') return { ok: true, value: '' };
    let neg = false, m = s.match(/^\((.*)\)$/);
    if (m) { neg = true; s = m[1]; }
    s = s.replace(/%$/, '');
    let mult = 1;
    m = s.match(/^(.*?)(k|m|ألف|الف|مليون)$/i);
    if (m) { mult = UNIT[m[2].toLowerCase()]; s = m[1]; }
    if (!/^[+-]?[\d.,]+$/.test(s) || !/\d/.test(s)) return bad(L('This is not a number. Type digits only, such as 12,500.', 'هذا ليس رقمًا. اكتب أرقامًا فقط مثل 12,500.'));
    if ((s.match(/\./g) || []).length > 1) return bad(L('There is more than one decimal point. Use commas for thousands: 1,200,000.', 'توجد أكثر من علامة عشرية. استخدم الفاصلة للآلاف: 1,200,000.'));
    if (s.indexOf(',') >= 0 && !/^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return bad(L('The comma is in an unusual place. Use a dot for decimals (2.5) and commas for thousands (2,500).', 'الفاصلة في مكان غير معتاد. استخدم النقطة للكسور (2.5) والفاصلة للآلاف (2,500).'));
    const n = parseFloat(s.replace(/,/g, '')) * mult;
    return isFinite(n) ? { ok: true, value: neg ? -n : n } : bad(L('This is not a number.', 'هذا ليس رقمًا.'));
  }

  const median = a => { const b = a.slice().sort((x, y) => x - y), k = b.length >> 1; return b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2; };
  /** The figure the user probably meant when v is far from what is usual: one or more zeros too many or too few. */
  function zeroFix(v, usual) {
    for (const f of [10, 100, 1000]) {
      if (v / f > usual / 2 && v / f < usual * 2) return v / f;
      if (v * f > usual / 2 && v * f < usual * 2) return v * f;
    }
    return null;
  }

  function list(state, res) {
    const out = [], V = res.V, H = res.H, P = res.P, Y = res.years, hist = state.hist || {}, A = state.assume || {};
    const okd = (state.meta || {}).okChecks || {};
    // sev: bad = certainly wrong, warn = looks unusual. p / i: the cell (data-p, data-i). value: the figure judged.
    const add = (rule, sev, page, p, i, value, msg, fix) => {
      const id = rule + '|' + p + '|' + (i == null ? '' : i);
      if (sev === 'warn' && okd[id] === String(value)) return;
      out.push({ id, sev, page, p, i: i == null ? null : i, value, msg, fix: fix == null ? null : fix });
    };
    const each = (n, f) => { for (let i = 0; i < n; i++) f(i); };
    const name = l => (l.custom ? l.label : tr(l.label));

    // ---- past results
    res.lines.forEach(l => {
      if (l.kind === 'calc') return;
      const p = 'hist.' + l.key, a = hist[l.key] || [], nm = name(l);
      each(H, i => {
        const v = num(a[i]);
        if (v < 0 && !l.signed && !l.raw) add('neg', 'warn', 'spread', p, i, v, L(nm + ' ' + Y[i] + ' is negative. Type costs and balances as positive numbers; the app subtracts them.', nm + ' ' + Y[i] + ' رقم سالب. اكتب التكاليف والأرصدة موجبة؛ فالتطبيق يطرحها.'), -v);
      });
      if (l.signed || l.raw || l.key === 'cash') return;
      const flow = { sales: 1, cogs: 1, sga: 1 }[l.key], limit = flow ? 5 : 8;
      each(H, i => {
        const v = Math.abs(num(a[i])), others = [];
        each(H, k => { if (k !== i && num(a[k])) others.push(Math.abs(num(a[k]))); });
        if (!others.length) return;
        const usual = median(others);
        if (!v) { if (flow && others.length === H - 1 && i > 0) add('gap', 'warn', 'spread', p, i, 0, L(nm + ' ' + Y[i] + ' is empty but the other years are filled in.', nm + ' ' + Y[i] + ' فارغ بينما السنوات الأخرى مكتملة.')); return; }
        const r = v / usual;
        // a year close to any other year is fine: the other one is the odd one out
        if (others.some(o => v / o < limit * 0.6 && o / v < limit * 0.6)) return;
        // with two years only, either could be the wrong one: point at the later year
        if ((r >= limit || r <= 1 / limit) && !(others.length === 1 && i === 0)) {
          const f = zeroFix(v, usual);
          add('jump', 'warn', 'spread', p, i, v, L(nm + ' ' + Y[i] + ' is ' + fmt(v) + ', but other years are about ' + fmt(usual) + '.' + (f ? ' A zero may be ' + (r > 1 ? 'extra' : 'missing') + '.' : ''),
            nm + ' ' + Y[i] + ' يساوي ' + fmt(v) + ' بينما السنوات الأخرى نحو ' + fmt(usual) + '.' + (f ? (r > 1 ? ' ربما يوجد صفر زائد.' : ' ربما يوجد صفر ناقص.') : '')), f);
        }
      });
    });
    each(H, i => {
      const s = V.sales[i], c = -V.cogs[i];
      if (s > 0 && c > s) add('cogs', 'warn', 'spread', 'hist.cogs', i, c, L('Cost of sales ' + Y[i] + ' is higher than sales, so every sale loses money.', 'تكلفة المبيعات ' + Y[i] + ' أعلى من المبيعات، أي أن كل عملية بيع تخسر.'));
      if (-V.accumDep[i] > V.building[i] + V.machinery[i] + 0.5) add('dep', 'bad', 'spread', 'hist.accumDep', i, -V.accumDep[i], L('Accumulated depreciation ' + Y[i] + ' is more than the buildings and equipment cost.', 'مجمع الإهلاك ' + Y[i] + ' أكبر من تكلفة المباني والمعدات.'));
      const d = V.check[i];
      // profits kept roll forward, so one mistake shows the same difference in every later year: report it where it starts
      if (Math.abs(d) > 0.5 && !(i > 0 && Math.abs(d - V.check[i - 1]) < 1)) {
        const D = Math.round(Math.abs(d)); let hint = '';
        const same = f => res.lines.find(l => l.kind !== 'calc' && ['is', 'memo'].indexOf(l.st) < 0 && Math.abs(Math.abs(num((hist[l.key] || [])[i])) - f) < 1);
        const one = same(D), half = D % 2 === 0 ? same(D / 2) : null;
        if (one) hint = L(' It equals “' + name(one) + '”: check that it is typed once and in the right year.', ' الفرق يساوي «' + name(one) + '»: تأكد أنه مكتوب مرة واحدة وفي السنة الصحيحة.');
        else if (half) hint = L(' It is twice “' + name(half) + '”: that item may be on the wrong side.', ' الفرق ضعف «' + name(half) + '»: ربما وُضع البند في الجانب الخطأ.');
        else if (out.some(x => x.i === i && x.id.indexOf('jump|') === 0)) hint = L(' Start with the unusual figure for this year.', ' ابدأ بالرقم غير المعتاد في هذه السنة.');
        else if (D % 9 === 0) hint = L(' It divides by 9, which often means two digits were swapped (54 typed as 45).', ' الفرق يقبل القسمة على 9، وهذا يعني غالبًا تبديل رقمين (54 كُتبت 45).');
        add('balance', 'bad', 'spread', 'hist.cash', i, d, L('The ' + Y[i] + ' balance sheet is out by ' + fmt(D) + ': what the business owns is ' + (d > 0 ? 'more' : 'less') + ' than what it owes plus the owner’s money.' + hint,
          'ميزانية ' + Y[i] + ' غير متوازنة بفرق ' + fmt(D) + ': ما تملكه الشركة ' + (d > 0 ? 'أكبر' : 'أقل') + ' مما عليها زائد أموال المالك.' + hint));
      }
    });

    // ---- forecast drivers: the same finding in several years is reported once
    const FRACTION = { sales: 1, cogs: 1, sga: 1, currentTax: 1, commonDiv: 1 };
    const segs = state.useSegments && res.schedules.sg.any;
    res.lines.forEach(l => {
      if (l.kind !== 'in' || !l.methods || (segs && (l.key === 'sales' || l.key === 'cogs'))) return;
      const a = A[l.key] || {}, m = a.method || l.def, vals = a.values || [], p = 'assume.' + l.key + '.values', nm = name(l), seen = {};
      if (m === 'flat') return;
      const once = (rule, sev, k, msg, fix) => { if (!seen[rule]) { seen[rule] = 1; add(rule, sev, 'assume', p, k, num(vals[k]), msg, fix); } };
      const avg = root.SV.histAverage(res, l.key, m);
      each(P, k => {
        if (!filled(vals[k])) return;
        const v = +vals[k], y = Y[H + k], pct = root.SV.PCT_METHODS[m];
        if (pct && FRACTION[l.key] && v !== 0 && Math.abs(v) < 1) once('fraction', 'warn', k, L(nm + ' ' + y + ' is ' + fmt(v) + '%, less than one percent. Percentages are typed as whole numbers: 12 means 12%.', nm + ' ' + y + ' يساوي ' + fmt(v) + '% أي أقل من واحد بالمئة. اكتب النسبة رقمًا صحيحًا: 12 تعني 12%.'), Math.round(v * 1e4) / 100);
        else if (m === 'growth' && (v > 100 || v < -50)) once('growth', 'warn', k, L(nm + ' ' + (v > 0 ? 'more than doubles' : 'falls by more than half') + ' in ' + y + ' (' + fmt(v) + '%).', nm + (v > 0 ? ' يزيد عن الضعف في ' : ' ينخفض أكثر من النصف في ') + y + ' (' + fmt(v) + '%).'));
        else if ((m === 'pctSales' || m === 'taxRate' || m === 'payout' || m === 'pctTax') && v > 100) once('over', 'warn', k, L(nm + ' ' + y + ' is ' + fmt(v) + '%, more than the whole amount it is taken from.', nm + ' ' + y + ' يساوي ' + fmt(v) + '%، أي أكثر من كامل المبلغ المحسوب منه.'));
        else if (m === 'taxRate' && v > 50) once('tax', 'warn', k, L('A tax rate of ' + fmt(v) + '% is unusually high.', 'نسبة ضريبة ' + fmt(v) + '% مرتفعة بشكل غير معتاد.'));
        else if (m.indexOf('days') === 0 && v > 365) once('days', 'warn', k, L(nm + ' ' + y + ' is ' + fmt(v) + ' days, longer than a year.', nm + ' ' + y + ' يساوي ' + fmt(v) + ' يومًا، أي أكثر من سنة.'));
        else if (v < 0 && m !== 'growth' && !l.signed && !l.raw) once('negd', 'warn', k, L(nm + ' ' + y + ' is negative. Type it as a positive number.', nm + ' ' + y + ' رقم سالب. اكتبه موجبًا.'), -v);
        else if (m === 'pctSales' && (l.key === 'cogs' || l.key === 'sga') && isFinite(avg) && avg > 0 && Math.abs(v - avg) > 20) once('far', 'warn', k, L(nm + ' ' + y + ' is ' + fmt(v) + '% of revenue; in past years it was about ' + fmt(Math.round(avg)) + '%.', nm + ' ' + y + ' يساوي ' + fmt(v) + '% من الإيرادات؛ وكان نحو ' + fmt(Math.round(avg)) + '% في السنوات السابقة.'));
        else if (m === 'value' && FRACTION[l.key] && v > 0 && Math.abs(V[l.key][H - 1]) > 1) {
          const u = Math.abs(V[l.key][H - 1]), r = v / u;
          if ((r >= 8 || r <= 1 / 8) && l.key !== 'currentTax' && l.key !== 'commonDiv') once('jumpf', 'warn', k, L(nm + ' ' + y + ' is ' + fmt(v) + '; last year it was ' + fmt(u) + '.', nm + ' ' + y + ' يساوي ' + fmt(v) + '؛ وكان ' + fmt(u) + ' في السنة الماضية.'), zeroFix(v, u));
        }
      });
    });

    // ---- products
    if (state.useSegments) (state.segments || []).forEach(s => {
      if (s.enabled === false) return;
      const p = 'segments.#' + s.id, nm = s.name || L('Product', 'منتج');
      let once = 0;
      each(P, k => {
        const c = num((s.cogsPct || [])[k]);
        if (!once && c > 100) { once = 1; add('segc', 'warn', 'segments', p + '.cogsPct', k, c, L(nm + ' costs more than it sells for in ' + Y[H + k] + ' (' + fmt(c) + '% of its revenue).', nm + ' يتكلف أكثر من سعر بيعه في ' + Y[H + k] + ' (' + fmt(c) + '% من إيراده).')); }
        else if (!once && c > 0 && c < 1) { once = 1; add('segf', 'warn', 'segments', p + '.cogsPct', k, c, L(nm + ': the cost is ' + fmt(c) + '%. Type 60 for 60%.', nm + ': التكلفة ' + fmt(c) + '%. اكتب 60 لنسبة 60%.'), Math.round(c * 1e4) / 100); }
      });
    });

    // ---- purchases and loans
    ['land', 'building', 'machinery', 'cip'].forEach(k0 => {
      const a = ((state.fixedAssets || {}).additions || {})[k0] || [];
      each(P, k => { if (num(a[k]) < 0) add('capex', 'warn', 'fixed', 'fixedAssets.additions.' + k0, k, num(a[k]), L('A purchase in ' + Y[H + k] + ' is negative.', 'قيمة شراء سالبة في ' + Y[H + k] + '.'), -num(a[k])); });
    });
    const rate = (p, r, nm) => {
      if (r > 0 && r < 1) add('rate', 'warn', 'debt', p, null, r, L(nm + ': the interest rate is ' + fmt(r) + '%. Type 20 for 20%.', nm + ': سعر الفائدة ' + fmt(r) + '%. اكتب 20 لنسبة 20%.'), Math.round(r * 1e4) / 100);
      else if (r > 60 || r < 0) add('rate', 'warn', 'debt', p, null, r, L(nm + ': an interest rate of ' + fmt(r) + '% is unusual.', nm + ': سعر فائدة ' + fmt(r) + '% غير معتاد.'));
    };
    const D = state.debt || {}, sum = a => (a || []).slice(0, P).reduce((t, x) => t + num(x), 0);
    (D.existing || []).forEach(t => {
      const p = 'debt.existing.#' + t.id, nm = t.name || L('Loan', 'قرض'); rate(p + '.rate', num(t.rate), nm);
      if (sum(t.cp) > num(t.lt0) + 0.5) add('repay', 'bad', 'debt', p + '.cp', 0, sum(t.cp), L(nm + ': the repayments add up to ' + fmt(sum(t.cp)) + ', more than the ' + fmt(num(t.lt0)) + ' still owed long-term.', nm + ': مجموع الأقساط ' + fmt(sum(t.cp)) + ' أكبر من الرصيد طويل الأجل ' + fmt(num(t.lt0)) + '.'));
    });
    (D.newDebt || []).forEach(t => {
      const p = 'debt.newDebt.#' + t.id, nm = t.name || L('New loan', 'قرض جديد'); rate(p + '.rate', num(t.rate), nm);
      if (sum(t.cp) > sum(t.draw) + 0.5) add('repay', 'bad', 'debt', p + '.cp', 0, sum(t.cp), L(nm + ': the repayments add up to ' + fmt(sum(t.cp)) + ', more than the ' + fmt(sum(t.draw)) + ' received.', nm + ': مجموع الأقساط ' + fmt(sum(t.cp)) + ' أكبر من المبلغ المستلم ' + fmt(sum(t.draw)) + '.'));
    });

    // ---- value
    const v = state.valuation || {};
    if (v.terminal !== 'exit' && res.dcf && res.dcf.wacc <= res.dcf.g) add('value', 'bad', 'valuation', 'valuation.growth', null, num(v.growth), L('Long-term growth must be lower than the required return, or the value cannot be worked out.', 'يجب أن يكون النمو طويل الأجل أقل من العائد المطلوب وإلا تعذر حساب القيمة.'));
    if (num(v.simpleRate) > 0 && num(v.simpleRate) < 1) add('ret', 'warn', 'valuation', 'valuation.simpleRate', null, num(v.simpleRate), L('The required return is ' + fmt(num(v.simpleRate)) + '%. Type 25 for 25%.', 'العائد المطلوب ' + fmt(num(v.simpleRate)) + '%. اكتب 25 لنسبة 25%.'), Math.round(num(v.simpleRate) * 1e4) / 100);
    return out.sort((a, b) => (a.sev === b.sev ? 0 : a.sev === 'bad' ? -1 : 1));
  }

  /** Where a statement figure can be changed: 'edit' here, or the page that works it out ('segments', 'fixed', 'debt'), or null for a total. */
  function editable(state, res, key, i) {
    const l = res.by[key];
    if (!l || l.kind === 'calc') return null;
    if (i < res.H) return 'edit';
    if (l.kind === 'sched') return key === 'interest' || key === 'debtCurrent' || key === 'debtNonCurrent' ? 'debt' : key === 'accumAmort' ? null : 'fixed';
    if ((key === 'sales' || key === 'cogs') && state.useSegments && res.schedules.sg.any) return 'segments';
    return 'edit';
  }

  /** Set the figure of one line in one year (as the user would type it). Returns false, with the model unchanged, when it cannot be reached. */
  function setLine(state, key, i, typed) {
    const SV = root.SV, run = () => SV.run(state, { skipValuation: true }), r0 = run(), l = r0.by[key], H = r0.H, P = r0.P;
    if (i < H) { const h = state.hist[key] || (state.hist[key] = []); h[i] = typed === '' ? '' : l.signed || l.raw ? typed : Math.abs(typed); return true; }
    const k = i - H, before = state.assume[key] ? JSON.stringify(state.assume[key]) : null, natural = x => (l.signed || l.raw ? x : Math.abs(x));
    const goal = l.signed || l.raw ? num(typed) : l.sign * Math.abs(num(typed));
    const at = () => run().V[key][i], hit = v => Math.abs(v - goal) <= Math.max(0.5, Math.abs(goal) * 1e-6);
    const m = (state.assume[key] || {}).method || l.def, vals = [];
    for (let j = 0; j < P; j++) vals.push(num(((state.assume[key] || {}).values || [])[j]));
    const asAmounts = () => {
      const a = r0.V[key].slice(H).map(x => Math.round(natural(x) * 100) / 100);
      a[k] = natural(goal);
      if (m === 'flat') for (let j = k + 1; j < P; j++) a[j] = a[k]; // "hold last year" keeps holding the new figure
      state.assume[key] = { method: 'value', values: a };
    };
    if (m === 'value' || m === 'flat') asAmounts();
    else {
      // every driver moves its line in a straight line, so two points give the driver value that produces the figure
      const set = x => { const w = vals.slice(); w[k] = x; state.assume[key] = { method: m, values: w }; };
      set(vals[k]); const f0 = at(); set(vals[k] + 1); const slope = at() - f0;
      if (Math.abs(slope) > 1e-9) set(Math.round((vals[k] + (goal - f0) / slope) * 1e8) / 1e8);
      if (Math.abs(slope) <= 1e-9 || !hit(at())) asAmounts();
    }
    if (hit(at())) return true;
    if (before) state.assume[key] = JSON.parse(before); else delete state.assume[key];
    return false;
  }

  root.SVChecks = { parse, list, editable, setLine };
})(typeof window !== 'undefined' ? window : globalThis);
