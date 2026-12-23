/* "Ask Claude" helper panel.
 *
 * Talks to the Claude API directly from this desktop app with the official Anthropic SDK
 * (@anthropic-ai/sdk, loaded on first use from jsDelivr). The user supplies their own API key.
 * Claude gets tools to read the model and to change forecast drivers, valuation inputs and loan terms;
 * every change made in a reply can be undone with one click.
 */
(function () {
  'use strict';
  const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.6.0/+esm';
  const MODELS = [
    ['claude-opus-5-5', 'Claude Opus 5.5 — most capable (default)'],
    ['claude-sonnet-5-5', 'Claude Sonnet 5.5 — faster, lower cost'],
    ['claude-haiku-5-5', 'Claude Haiku 5.5 — fastest, lowest cost']
  ];
  const FALLBACK_MODELS = { 'claude-opus-5-5': 1, 'claude-sonnet-5-5': 1 }; // models that accept server-side refusal fallbacks
  const KEY_STORE = 'sv:claudeKey', CFG_STORE = 'sv:claudeCfg';
  const MAX_TURNS = 8;

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }, del: k => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } } };

  let cfg = { model: 'claude-opus-5-5', remember: false };
  try { Object.assign(cfg, JSON.parse(ls.get(CFG_STORE) || '{}')); } catch (e) { /* ignore */ }
  let apiKey = ls.get(KEY_STORE) || '';
  let Anthropic = null, client = null, clientKey = '';
  let history = [];          // Anthropic message params (full assistant content kept, thinking blocks included)
  let busy = false, currentStream = null;

  // ------------------------------------------------------------------ model data for the tools
  const app = () => window.SVApp;
  const round = v => (isFinite(v) ? Math.round(v * 100) / 100 : null);
  function yearsInfo(res) { return res.years.map((y, i) => y + (i < res.H ? 'A' : 'E')); }
  function lineRows(res, secs) {
    return res.lines.filter(l => secs.indexOf(l.st) >= 0 && !l.check).filter(l => l.total || l.grand || l.sub || res.V[l.key].some(v => Math.abs(v) > 0.5))
      .map(l => ({ key: l.key, label: l.label, values: res.V[l.key].map(round) }));
  }
  function modelData(section) {
    const res = app().res(), st = app().state(), d = res.dcf, V = res.V;
    const base = { company: st.meta.company, units: ((st.meta.currency || '') + ' ' + (st.meta.units || '')).trim(), years: yearsInfo(res), note: 'A = actual, E = forecast. Expenses and outflows are negative.' };
    switch (section) {
      case 'income_statement': return Object.assign(base, { rows: lineRows(res, ['is', 'memo']) });
      case 'balance_sheet': return Object.assign(base, { rows: lineRows(res, ['ca', 'fa', 'nca', 'cl', 'ncl', 'eq']).concat([{ key: 'check', label: 'Balance check (assets − liabilities & equity)', values: V.check.map(round) }]) });
      case 'cash_flow': return Object.assign(base, { rows: SV.CF_ROWS.map(r => ({ key: r[0], label: r[1], values: res.cf[r[0]].map(round) })).filter(r => r.values.some(v => v && Math.abs(v) > 0.5)) });
      case 'ratios': return Object.assign(base, { groups: SV.KPI_GROUPS.map(g => ({ group: g[0], ratios: g[1].map(r => ({ key: r[0], label: r[1], format: r[2], values: res.ratios[r[0]].map(v => (isFinite(v) ? Math.round(v * 10000) / 10000 : null)) })) })),
        covenants: res.covenants.map(c => ({ test: c.label + ' ' + c.op + ' ' + c.threshold, results: c.results })) });
      case 'valuation': { const v = st.valuation; return Object.assign(base, { valuation_inputs: { required_return: v.simpleRate, growth: v.growth, terminal: v.terminal, exitMultiple: v.exitMultiple, taxRate: v.taxRate }, required_return_used_pct: round(d.wacc * 100),
        cash_flows: d.rows.year.map((y, k) => ({ year: y, operating_profit: round(d.rows.ebit[k]), tax: round(d.rows.taxOnEbit[k]), depreciation: round(d.rows.da[k]), equipment: round(d.rows.capex[k]), change_wc: round(d.rows.chgWC[k]), cash_earned: round(d.rows.fcff[k]), worth_today: round(d.rows.pv[k]) })),
        value_of_later_years: round(d.pvTV), value_before_loans: round(d.ev), loans: round(d.bridge.debt), cash: round(d.bridge.cash), business_value: round(d.bridge.equity), later_years_share_pct: round(d.tvShare * 100) }); }
      case 'growth': { const lad = SVGrow.ladder(st, res), be = SVGrow.breakEven(res, res.H - 1);
        return Object.assign(base, { note: 'Growth steps judged from the last actual year, the sales needed to cover costs, and ideas tested on a copy of the model (effect on first-forecast-year profit and cash, and on business value).', steps: lad.steps.map(x => ({ title: x.title, reached: x.ok, now: x.now, advice: x.todo })), next_step: lad.next == null ? 'all reached' : lad.steps[lad.next].title,
          break_even_sales_per_month: round(be.month), actual_sales_per_month: round(be.salesMonth), ideas: SVGrow.ideas(st, res).map(x => ({ idea: x.title, size: x.size + (x.unit === '%' ? '%' : ' days'), chosen: x.on, profit: round(x.effect.profit), cash: round(x.effect.cash), business_value: round(x.effect.value), how: x.how })) }); }
      case 'assumptions': return Object.assign(base, { forecast_years: res.years.slice(res.H), note: 'Percent methods take numbers like 65 for 65%. Days methods take days. "flat" holds last year. "growth" = last year × (1 + rate).',
        drivers: res.lines.filter(l => l.kind === 'in' && l.methods).map(l => { const a = st.assume[l.key] || {}; return { line: l.key, label: l.label, method: a.method || l.def, allowed_methods: l.methods, values: (a.values || []).slice(0, res.P), last_actual: round(V[l.key][res.H - 1]), historical_average_for_method: round(SV.histAverage(res, l.key, a.method || l.def)) }; }) });
      case 'debt': return Object.assign(base, {
        existing: (st.debt.existing || []).map((t, n) => ({ id: t.id, name: t.name, rate_pct: t.rate, rate_step_pp_per_year: t.rateStep || 0, pik: !!t.pik, opening_current: t.cp0, opening_long_term: t.lt0, current_portion_schedule: t.cp, long_term_balance: res.schedules.ed.tranches[n].lt.map(round), interest: res.schedules.ed.tranches[n].interest.map(round) })),
        new_loans: (st.debt.newDebt || []).map((t, n) => ({ id: t.id, name: t.name, rate_pct: t.rate, rate_step_pp_per_year: t.rateStep || 0, pik: !!t.pik, drawdowns: t.draw, current_portion_schedule: t.cp, long_term_balance: res.schedules.nf.tranches[n].lt.map(round), interest: res.schedules.nf.tranches[n].interest.map(round) })),
        revolver: { id: 'revolver', rate_pct: (st.debt.revolver || {}).rate, rate_step_pp_per_year: (st.debt.revolver || {}).rateStep || 0, balance: (st.debt.revolver || {}).balance },
        leases: (st.debt.leases || []).map(t => ({ id: t.id, name: t.name, pv: t.pv0, rate_pct: t.rate })),
        financing_needed_by_year: V.fundingGap.slice(res.H).map(round), surplus_cash_invested_by_year: V.excessSec.slice(res.H).map(round) });
      case 'fixed_assets': return Object.assign(base, { additions: st.fixedAssets.additions, disposals: st.fixedAssets.disposals, gross_plant: V.grossPlant.map(round), net_ppe: V.netPPE.map(round), depreciation: V.depOpex.map(x => round(-x)) });
      case 'risks': {
        const sz = SVRisks.sizeOf(st, res);
        return Object.assign(base, { industry: st.meta.industry || 'not set', size: sz.key, size_is_automatic: sz.isAuto, note: 'Each risk has a type, a level, how the user will avoid it (empty = not written yet) and a suggested way to avoid it.',
          risks: SVRisks.all(st, res).filter(r => !r.off).map(r => ({ title: r.title, type: r.cat, source: r.source, why: r.why, level: r.auto ? r.level.k : null, how_to_avoid: r.avoid, suggested_how_to_avoid: r.sug })) });
      }
      case 'checks': {
        const out = [];
        res.years.forEach((y, i) => { if (Math.abs(V.check[i]) > 0.5) out.push('Balance sheet off by ' + Math.round(V.check[i]) + ' in ' + y); });
        res.years.forEach((y, i) => { if (i >= res.H && Math.abs(res.cf.reconcile[i]) > 0.5) out.push('Cash flow does not reconcile in ' + y); });
        return Object.assign(base, { issues: out, financing_needed_by_year: V.fundingGap.slice(res.H).map(round) });
      }
      default: { // overview
        return Object.assign(base, { summary: SVReport.story(st, res).map(s => s.replace(/<[^>]+>/g, '')), key: { business_value: round(d.bridge.equity), value_before_loans: round(d.ev), required_return_pct: round(d.wacc * 100),
          revenue: V.sales.map(round), ebitda_margin_pct: res.ratios.ebitdaPct.map(v => round(v * 100)), net_profit: V.npaui.map(round), free_cash_flow: res.cf.fcf.map(round), financing_needed: V.fundingGap.map(round) }, pages: app().pages() });
      }
    }
  }
  function keyFigures() {
    const r = app().res(), d = r.dcf;
    return { business_value: round(d.bridge.equity), first_forecast_year_profit: round(r.V.npaui[r.H]), peak_financing_needed: round(Math.max.apply(null, r.V.fundingGap.slice(r.H))),
      model_balanced: !r.V.check.some(x => Math.abs(x) > 0.5) };
  }

  // ------------------------------------------------------------------ tools
  const SECTIONS = ['overview', 'income_statement', 'balance_sheet', 'cash_flow', 'ratios', 'valuation', 'assumptions', 'debt', 'fixed_assets', 'checks', 'risks', 'growth'];
  const VAL_FIELDS = { simpleRate: 'n', taxRate: 'n', growth: 'n', exitMultiple: 'n', terminal: ['gordon', 'exit'] };
  const TOOLS = [
    { name: 'get_model_data', eager_input_streaming: true,
      description: 'Read the current financial model. Always call this before answering questions about numbers; never guess figures. Sections: overview (summary + key figures), income_statement, balance_sheet, cash_flow, ratios (the KPIs, incl. loan covenant results), valuation (DCF), assumptions (every forecast driver with its method, allowed methods, values and historical average), debt (loans, credit line (id revolver), leases, financing needed), fixed_assets, checks (balance and reconciliation problems).',
      input_schema: { type: 'object', properties: { section: { type: 'string', enum: SECTIONS } }, required: ['section'], additionalProperties: false } },
    { name: 'update_assumptions', eager_input_streaming: true,
      description: 'Change forecast drivers. Each change names a line key (from get_model_data assumptions), optionally a new method (must be one of that line\'s allowed_methods), and either `values` (one number per forecast year, first year first) or `value` (same number for every year). Percent methods take numbers like 12 for 12%. Changes apply immediately; the user can undo them. Only change what the user asked for.',
      input_schema: { type: 'object', properties: { changes: { type: 'array', items: { type: 'object', properties: { line: { type: 'string' }, method: { type: 'string' }, value: { type: 'number' }, values: { type: 'array', items: { type: 'number' } } }, required: ['line'], additionalProperties: false } } }, required: ['changes'], additionalProperties: false } },
    { name: 'update_valuation_inputs', eager_input_streaming: true,
      description: 'Change the inputs of the business value. Numbers like 25 for 25%: simpleRate (the required return a year), taxRate, growth (long-term growth). exitMultiple is a plain number of years of cash profit. terminal is "gordon" (the business keeps growing) or "exit" (it is sold).',
      input_schema: { type: 'object', properties: { simpleRate: { type: 'number' }, taxRate: { type: 'number' }, growth: { type: 'number' }, exitMultiple: { type: 'number' }, terminal: { type: 'string', enum: ['gordon', 'exit'] } }, additionalProperties: false } },
    { name: 'update_loan_terms', eager_input_streaming: true,
      description: 'Change the interest terms of one loan (id from get_model_data debt; the credit line has id "revolver"): rate (% a year), rate_step (percentage points added each year, e.g. 0.5), pik (true = interest is added to the principal instead of paid in cash; not for the credit line).',
      input_schema: { type: 'object', properties: { loan_id: { type: 'string' }, rate: { type: 'number' }, rate_step: { type: 'number' }, pik: { type: 'boolean' } }, required: ['loan_id'], additionalProperties: false } },
    { name: 'open_page', eager_input_streaming: true,
      description: 'Show a page of the app to the user: dashboard (summary), spread (past results), assume (forecast), segments (products), fixed (equipment), debt (loans & cash), statements, ratios (key ratios), valuation (business value), risks, grow (growth plan).',
      input_schema: { type: 'object', properties: { page: { type: 'string', enum: ['dashboard', 'spread', 'assume', 'segments', 'fixed', 'debt', 'statements', 'ratios', 'valuation', 'risks', 'grow'] } }, required: ['page'], additionalProperties: false } }
  ];

  const isNum = v => typeof v === 'number' && isFinite(v);
  /** Runs one tool call. Returns { content, isError, changed }. Inputs are validated here (the stream may deliver partial JSON). */
  function runTool(name, input) {
    input = input && typeof input === 'object' ? input : {};
    const st = app().state(), res = app().res();
    if (name === 'get_model_data') {
      if (SECTIONS.indexOf(input.section) < 0) return err('section must be one of ' + SECTIONS.join(', '));
      return ok(modelData(input.section));
    }
    if (name === 'update_assumptions') {
      if (!Array.isArray(input.changes) || !input.changes.length) return err('changes must be a non-empty array');
      const lines = {}; res.lines.forEach(l => { if (l.kind === 'in' && l.methods) lines[l.key] = l; });
      for (const c of input.changes) {
        const l = c && lines[c.line];
        if (!l) return err('unknown line "' + (c && c.line) + '"; use a line key from get_model_data assumptions');
        if (c.method !== undefined && l.methods.indexOf(c.method) < 0) return err('method "' + c.method + '" is not allowed for ' + c.line + '; allowed: ' + l.methods.join(', '));
        if (c.values !== undefined && (!Array.isArray(c.values) || !c.values.length || c.values.length > res.P || !c.values.every(isNum))) return err('values for ' + c.line + ' must be 1–' + res.P + ' numbers');
        if (c.value !== undefined && !isNum(c.value)) return err('value for ' + c.line + ' must be a number');
      }
      const before = keyFigures();
      input.changes.forEach(c => {
        const a = st.assume[c.line] || (st.assume[c.line] = { method: lines[c.line].def, values: [] });
        if (c.method) a.method = c.method;
        if (c.value !== undefined) a.values = new Array(res.P).fill(c.value);
        if (c.values) { const prev = (a.values || []).slice(); a.values = new Array(res.P).fill('').map((_, k) => (k < c.values.length ? c.values[k] : (prev[k] !== undefined ? prev[k] : c.values[c.values.length - 1]))); }
      });
      app().commit();
      return ok({ applied: input.changes.length, before, after: keyFigures() }, true);
    }
    if (name === 'update_valuation_inputs') {
      const keys = Object.keys(input);
      if (!keys.length) return err('give at least one field');
      for (const k of keys) {
        const t = VAL_FIELDS[k];
        if (!t) return err('unknown field ' + k);
        if (t === 'n' && !isNum(input[k])) return err(k + ' must be a number');
        if (t === 'b' && typeof input[k] !== 'boolean') return err(k + ' must be true or false');
        if (Array.isArray(t) && t.indexOf(input[k]) < 0) return err(k + ' must be one of ' + t.join(', '));
      }
      const before = keyFigures();
      Object.assign(st.valuation, input);
      app().commit();
      return ok({ applied: keys, before, after: keyFigures() }, true);
    }
    if (name === 'update_loan_terms') {
      const id = input.loan_id;
      const loan = id === 'revolver' ? (st.debt.revolver || (st.debt.revolver = { rate: 0, balance: [] })) : (st.debt.existing || []).concat(st.debt.newDebt || []).find(t => t.id === id);
      if (!loan) return err('unknown loan_id "' + id + '"; use an id from get_model_data debt');
      if (input.rate !== undefined && !isNum(input.rate)) return err('rate must be a number');
      if (input.rate_step !== undefined && !isNum(input.rate_step)) return err('rate_step must be a number');
      if (input.pik !== undefined && (typeof input.pik !== 'boolean' || id === 'revolver')) return err(id === 'revolver' ? 'the revolver does not support PIK' : 'pik must be true or false');
      const before = keyFigures();
      if (input.rate !== undefined) loan.rate = input.rate;
      if (input.rate_step !== undefined) loan.rateStep = input.rate_step;
      if (input.pik !== undefined) loan.pik = input.pik;
      app().commit();
      return ok({ loan: loan.name || 'revolver', before, after: keyFigures() }, true);
    }
    if (name === 'open_page') {
      if (app().pages().indexOf(input.page) < 0) return err('unknown page');
      app().goTo(input.page);
      return ok({ opened: input.page });
    }
    return err('unknown tool ' + name);
    function ok(v, changed) { return { content: JSON.stringify(v), isError: false, changed: !!changed }; }
    function err(msg) { return { content: msg, isError: true, changed: false }; }
  }

  function systemPrompt() {
    return [
      'You are the built-in assistant of "Spreads & Valuation", an app that helps owners of micro and small companies plan their money, see what the business is worth, avoid risks and grow. Many users are not accountants: use everyday words and explain any finance term in a few words.',
      'The app holds one company model: past years (A) and forecast years (E) of income statement, balance sheet and cash flow, key ratios, loans and an overdraft, a business value (future cash discounted at one required return), risks, and a growth plan.',
      'Forecast lines are driven by methods such as growth %, % of revenue, days of revenue/cost of sales, % of depreciable PP&E (buildings + machinery; land and work in progress are not depreciated), tax rate (with tax losses carried forward), payout ratio, hold last year, or a fixed amount. Each forecast year balances through "financing needed" (a cash shortfall, shown as a liability, charged interest on its opening balance) or "surplus cash invested" (an asset, earning interest on its opening balance).',
      'The Risks page lists risks found automatically from the numbers, the industry and the company size, grouped by type, with how to avoid each one (get_model_data section "risks"). When asked about risks, read it, name the type of each risk and give practical, specific ways to avoid it.',
      'The Growth plan page (get_model_data section "growth") shows five growth steps, the sales needed to cover costs, and improvement ideas tested on the model. When asked how to grow or improve, read it and give the next step first, then the ideas with the largest effect, in the company\'s own numbers. Do not suggest things only large or listed companies do.',
      'How to work:',
      '- Use get_model_data to look up figures before you discuss them. Never invent or estimate numbers the tools can give you.',
      '- When the user asks you to change something, make exactly that change with the update tools, then report what changed in the key figures (the tool result includes before/after). Changes apply immediately and the user can undo them from the chat.',
      '- If a request is ambiguous (for example which loan or which years), ask one short question instead of guessing.',
      '- Explain in plain language for a business reader; define jargon briefly when you use it. Be concise: short paragraphs or bullet points, and small tables only when they help.',
      '- Amounts are in the model\'s units (see the units field). Expenses and outflows are stored as negative numbers; present them naturally.',
      '- Answer in the language the user writes in.' + (window.SVI18n && SVI18n.isAr ? ' The app is shown in Arabic, so reply in Arabic (Modern Standard Arabic, standard Arabic finance terms) unless the user writes in another language. Keep numbers in Western digits as the app shows them.' : ''),
      '- You give analysis of the user\'s own model, not personal investment advice.'
    ].join('\n');
  }

  // ------------------------------------------------------------------ SDK / API
  async function getClient() {
    if (!apiKey) throw new UserFacing('Add your Anthropic API key in settings (⚙) to start.');
    if (!Anthropic) {
      try { Anthropic = (await import(SDK_URL)).default; }
      catch (e) { throw new UserFacing('Could not load the Claude connector. Check your internet connection and try again.'); }
    }
    if (!client || clientKey !== apiKey) {
      // The key stays on this computer; requests go straight from this app to the Claude API.
      client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
      clientKey = apiKey;
    }
    return client;
  }
  function UserFacing(msg) { this.message = msg; }
  function friendlyError(e) {
    if (e instanceof UserFacing) return e.message;
    if (Anthropic && Anthropic.APIUserAbortError && e instanceof Anthropic.APIUserAbortError) return 'Stopped.';
    if (Anthropic && e instanceof Anthropic.AuthenticationError) return 'Your API key was not accepted. Check it in settings (⚙).';
    if (Anthropic && e instanceof Anthropic.PermissionDeniedError) return 'This API key does not have access to that model. Try another model in settings.';
    if (Anthropic && e instanceof Anthropic.RateLimitError) return 'Too many requests right now (rate limit). Wait a moment and try again.';
    if (Anthropic && e instanceof Anthropic.BadRequestError) return 'The request was rejected: ' + (e.message || 'bad request') + '. Starting a new chat usually helps.';
    if (Anthropic && e instanceof Anthropic.APIConnectionError) return 'Could not reach the Claude API. Check your internet connection.';
    if (Anthropic && e instanceof Anthropic.APIError) return 'The Claude API returned an error (' + (e.status || '?') + '). Please try again.';
    if (e && e.name === 'AbortError') return 'Stopped.';
    return 'Something went wrong: ' + ((e && e.message) || e);
  }

  async function send(text) {
    if (busy || !text.trim()) return;
    busy = true; setBusy(true);
    addBubble('user', esc(text).replace(/\n/g, '<br>'));
    const startLen = history.length;
    history.push({ role: 'user', content: text });
    const snap = app().snapshot();
    let changedSomething = false;
    const bubble = addBubble('assistant', '<span class="typing">Thinking…</span>');
    let textSoFar = '';
    try {
      const c = await getClient();
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        const params = {
          model: cfg.model, max_tokens: 16000,
          system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral' } }],
          tools: TOOLS, messages: history,
          thinking: { type: 'adaptive' },
          output_config: { effort: 'medium' }
        };
        if (FALLBACK_MODELS[cfg.model]) { params.betas = ['server-side-fallback-2026-07-01']; params.fallbacks = 'default'; }
        const stream = c.beta.messages.stream(params);
        currentStream = stream;
        stream.on('text', delta => { textSoFar += delta; renderBubble(bubble, textSoFar, true); });
        const msg = await stream.finalMessage();
        currentStream = null;
        history.push({ role: 'assistant', content: msg.content });
        if (msg.stop_reason === 'refusal') { textSoFar += (textSoFar ? '\n\n' : '') + '_Claude declined this request._'; break; }
        const uses = msg.content.filter(b => b.type === 'tool_use');
        if (!uses.length) break;
        if (msg.stop_reason === 'max_tokens') { textSoFar += '\n\n_The reply was cut off. Please ask again more specifically._'; break; }
        const results = uses.map(u => {
          const r = runTool(u.name, u.input);
          if (r.changed) changedSomething = true;
          noteTool(bubble, u.name, u.input, r);
          return { type: 'tool_result', tool_use_id: u.id, content: r.content, is_error: r.isError };
        });
        history.push({ role: 'user', content: results });
        if (textSoFar) textSoFar += '\n\n';
      }
      renderBubble(bubble, textSoFar || '_(no reply)_', false);
    } catch (e) {
      currentStream = null;
      renderBubble(bubble, textSoFar, false);
      bubble.insertAdjacentHTML('beforeend', '<div class="as-err">' + esc(friendlyError(e)) + '</div>');
      history.length = startLen; // drop the unfinished exchange so the next question starts from a valid conversation
    }
    if (changedSomething) {
      const undo = document.createElement('div');
      undo.className = 'as-undo';
      undo.innerHTML = '<span>Claude changed your model.</span><button class="small">Undo these changes</button>';
      undo.querySelector('button').addEventListener('click', () => { app().restore(snap); undo.innerHTML = '<span>Changes undone.</span>'; });
      bubble.appendChild(undo);
    }
    busy = false; setBusy(false); scrollDown();
  }

  // ------------------------------------------------------------------ rendering
  function md(src) {
    const lines = esc(src).split('\n'), out = [];
    let list = null, table = null;
    const inline = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])_(.+?)_(?=[\s).,!?]|$)/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
    const flush = () => { if (list) { out.push('</' + list + '>'); list = null; } if (table) { out.push(table.join('') + '</tbody></table></div>'); table = null; } };
    lines.forEach(l => {
      const t = l.trim();
      if (/^\|.*\|$/.test(t)) {
        if (/^\|[\s:|-]+\|$/.test(t)) return;
        const cells = t.slice(1, -1).split('|').map(x => inline(x.trim()));
        if (!table) { if (list) { out.push('</' + list + '>'); list = null; } table = ['<div class="as-tw"><table><thead><tr>' + cells.map(x => '<th>' + x + '</th>').join('') + '</tr></thead><tbody>']; }
        else table.push('<tr>' + cells.map(x => '<td>' + x + '</td>').join('') + '</tr>');
        return;
      }
      if (table) flush();
      let m;
      if ((m = /^[-*•]\s+(.*)/.exec(t))) { if (list !== 'ul') { flush(); out.push('<ul>'); list = 'ul'; } out.push('<li>' + inline(m[1]) + '</li>'); return; }
      if ((m = /^\d+[.)]\s+(.*)/.exec(t))) { if (list !== 'ol') { flush(); out.push('<ol>'); list = 'ol'; } out.push('<li>' + inline(m[1]) + '</li>'); return; }
      flush();
      if ((m = /^#{1,4}\s+(.*)/.exec(t))) { out.push('<h4>' + inline(m[1]) + '</h4>'); return; }
      if (t) out.push('<p>' + inline(t) + '</p>');
    });
    flush();
    return out.join('');
  }
  function addBubble(role, html) {
    const d = document.createElement('div');
    d.className = 'as-msg ' + role;
    d.innerHTML = '<div class="as-body" data-noi18n>' + html + '</div>';
    $('asLog').appendChild(d);
    scrollDown();
    return d;
  }
  function renderBubble(bubble, text, streaming) {
    bubble.querySelector('.as-body').innerHTML = (text ? md(text) : '') + (streaming ? '<span class="as-caret"></span>' : '');
    scrollDown();
  }
  const TOOL_LABEL = { get_model_data: 'Read', update_assumptions: 'Changed forecast drivers', update_valuation_inputs: 'Changed valuation inputs', update_loan_terms: 'Changed loan terms', open_page: 'Opened page' };
  function noteTool(bubble, name, input, r) {
    const tr = window.SVI18n ? SVI18n.t : s => s;
    let what = tr(TOOL_LABEL[name] || name);
    if (name === 'get_model_data') what += ' ' + tr(String(input.section || '').replace(/_/g, ' '));
    if (name === 'open_page') what += ': ' + input.page;
    if (name === 'update_assumptions' && Array.isArray(input.changes)) what += ': ' + input.changes.map(c => c.line).join(', ');
    const tag = document.createElement('div');
    tag.className = 'as-tool' + (r.isError ? ' err' : r.changed ? ' chg' : '');
    tag.textContent = (r.isError ? '⚠ ' : r.changed ? '✎ ' : '↳ ') + what + (r.isError ? ' — ' + r.content : '');
    bubble.insertBefore(tag, bubble.querySelector('.as-body'));
  }
  const scrollDown = () => { const l = $('asLog'); if (l) l.scrollTop = l.scrollHeight; };
  function setBusy(b) {
    $('asSend').hidden = b; $('asStop').hidden = !b; $('asInput').disabled = b;
    if (!b) $('asInput').focus();
  }

  // ------------------------------------------------------------------ panel
  const QUICK = ['How can I grow this business?', 'Summarise this model in plain words', 'Will I have enough cash?', 'What are the main risks for the business?', 'What is the business worth, and why?', 'Make sales growth 2 points lower every year'];
  function build() {
    document.body.insertAdjacentHTML('beforeend',
      '<button class="as-fab" id="asFab" title="Ask Claude about this model"><span>✦</span> Ask Claude</button>' +
      '<aside class="as-panel" id="asPanel" hidden aria-label="Ask Claude">' +
      '<header class="as-h"><div><b>✦ Ask Claude</b><small id="asModelLbl"></small></div><div class="as-hb">' +
      '<button class="icon" id="asNew" title="New chat">⟲</button><button class="icon" id="asCfgBtn" title="Settings">⚙</button><button class="icon" id="asClose" title="Close">✕</button></div></header>' +
      '<div class="as-cfg" id="asCfg" hidden>' +
      '<label class="field">Anthropic API key<input id="asKey" type="password" autocomplete="off" placeholder="sk-ant-…" spellcheck="false"></label>' +
      '<label class="as-row"><input type="checkbox" id="asRemember"> Remember the key on this computer</label>' +
      '<label class="field">Model<select id="asModel">' + MODELS.map(m => '<option value="' + m[0] + '">' + m[1] + '</option>').join('') + '</select></label>' +
      '<p class="as-note">Your key stays in this app. When you ask a question, the parts of the model Claude reads are sent to Anthropic’s API to produce the answer. API use is billed to your Anthropic account. Get a key at console.anthropic.com.</p>' +
      '<div class="as-row"><button class="primary small" id="asSave">Save</button><button class="small" id="asForget">Forget key</button></div></div>' +
      '<div class="as-log" id="asLog"></div>' +
      '<div class="as-quick" id="asQuick">' + QUICK.map(q => '<button class="small">' + esc(q) + '</button>').join('') + '</div>' +
      '<form class="as-in" id="asForm"><textarea id="asInput" rows="2" placeholder="Ask about your model, or ask Claude to change an assumption…"></textarea>' +
      '<button class="primary" id="asSend" type="submit">Send</button><button id="asStop" type="button" hidden>Stop</button></form></aside>');
    $('asFab').addEventListener('click', () => toggle(true));
    $('asClose').addEventListener('click', () => toggle(false));
    $('asCfgBtn').addEventListener('click', () => showCfg(!$('asCfg').hidden ? false : true));
    $('asNew').addEventListener('click', () => { if (busy) return; history = []; $('asLog').innerHTML = ''; welcome(); });
    $('asSave').addEventListener('click', saveCfg);
    $('asForget').addEventListener('click', () => { apiKey = ''; ls.del(KEY_STORE); $('asKey').value = ''; cfg.remember = false; $('asRemember').checked = false; ls.set(CFG_STORE, JSON.stringify(cfg)); welcome(true); });
    $('asForm').addEventListener('submit', e => { e.preventDefault(); const t = $('asInput').value; $('asInput').value = ''; send(t); });
    $('asInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('asForm').requestSubmit(); } });
    $('asStop').addEventListener('click', () => { if (currentStream) currentStream.abort(); });
    $('asQuick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) send(b.textContent); });
    document.addEventListener('click', e => { if (e.target.closest('[data-cmd="askClaude"]')) toggle(true); });
    updateModelLbl();
    welcome();
  }
  function toggle(open) {
    $('asPanel').hidden = !open; $('asFab').hidden = open;
    document.body.classList.toggle('as-open', open);
    if (open) { if (!apiKey) showCfg(true); else $('asInput').focus(); }
  }
  function showCfg(show) {
    $('asCfg').hidden = !show;
    if (show) { $('asKey').value = apiKey; $('asRemember').checked = !!cfg.remember; $('asModel').value = cfg.model; $('asKey').focus(); }
  }
  function saveCfg() {
    apiKey = $('asKey').value.trim();
    cfg.remember = $('asRemember').checked; cfg.model = $('asModel').value;
    if (cfg.remember && apiKey) ls.set(KEY_STORE, apiKey); else ls.del(KEY_STORE);
    ls.set(CFG_STORE, JSON.stringify(cfg));
    showCfg(false); updateModelLbl(); welcome(true);
  }
  function updateModelLbl() { const m = MODELS.find(x => x[0] === cfg.model); $('asModelLbl').textContent = m ? m[1].split(' — ')[0] : cfg.model; }
  function welcome(replace) {
    if (replace && $('asLog').querySelector('.as-welcome')) $('asLog').querySelector('.as-welcome').remove();
    if ($('asLog').children.length && !replace) return;
    const d = document.createElement('div');
    d.className = 'as-welcome';
    d.innerHTML = apiKey
      ? '<p><b>Hi! I can read this whole model.</b> Ask me to explain results, check for risks, compare years, or change an assumption — for example “raise running costs to 25% of sales” or “add 1 point a year to the loan rate”. Any change I make can be undone.</p>'
      : '<p><b>Connect Claude to start.</b> Open settings (⚙) and paste your Anthropic API key. You can get one at console.anthropic.com.</p>';
    $('asLog').prepend(d);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
  /** Open the panel and ask a question (used by the command bar). Without a key, the question waits in the box. */
  function ask(text) {
    toggle(true);
    if (apiKey && !busy) send(text); else $('asInput').value = text;
  }
  window.SVAssistant = { ask, runTool, modelData, md, TOOLS, systemPrompt, friendlyError, loadSdk: async () => (Anthropic = Anthropic || (await import(SDK_URL)).default) }; // for tests
})();
