/* Home page: a live cash river from the fictional demo company that steps through the forecast years,
   and a "continue your model" button for returning visitors. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const short = x => { const a = Math.abs(x); return a >= 1e6 ? (x / 1e6).toFixed(1) + 'm' : a >= 1e3 ? Math.round(x / 1e3) + 'k' : String(Math.round(x)); };
  const pct = v => (isFinite(v) ? (v * 100).toFixed(1) + '%' : 'n/a');

  // returning visitor: offer to continue their own model
  try {
    const raw = localStorage.getItem('spreads-valuation:v1');
    if (raw) {
      const name = (JSON.parse(raw).meta || {}).company;
      if (name && !/\(fictional\)|\(بيانات وهمية\)/.test(name)) { // not the example company
        $('ctaMain').href = 'app.html'; $('ctaMain').textContent = window.SVI18n && SVI18n.isAr ? 'تابع «' + name + '» ←' : 'Continue “' + name + '” →';
        $('ctaNote').textContent = 'Your model is saved in this browser. You can start a new one from the File menu.';
      }
    }
  } catch (e) { /* storage blocked: keep the default text */ }

  const res = SV.run(SVStore.demo());
  const yl = i => res.years[i] + (i < res.H ? 'A' : 'E');

  function riverData(i) {
    const V = res.V, cf = res.cf;
    const rev = V.sales[i], cogs = -V.cogs[i], ebitda = V.ebit[i] - V.depOpex[i] - V.otherAmort[i];
    const uses = [
      { name: 'Tax', value: -V.currentTax[i], kind: 'use' },
      { name: 'Interest & other', value: Math.max(0, -(V.npbt[i] - V.ebit[i])), kind: 'use' },
      { name: 'Equipment', value: Math.max(0, -(cf.capex[i] + cf.chgIntang[i])), kind: 'use' },
      { name: 'Stock & unpaid invoices', value: Math.max(0, -cf.chgWC[i]), kind: 'use' },
      { name: 'Cash left', value: Math.max(0, cf.fcf[i]), kind: 'cash' }
    ].filter(u => u.value > 0.5);
    return {
      revenue: rev,
      flows1: [{ name: 'Cost of sales', value: cogs, kind: 'cost' }, { name: 'Operating costs', value: Math.max(0, rev - cogs - ebitda), kind: 'cost' }, { name: 'Operating cash profit', value: ebitda, kind: 'cash' }],
      uses
    };
  }

  const years = [];
  for (let i = res.H; i < res.N; i++) years.push(i);
  let k = 0;
  function draw() {
    const i = years[k];
    $('heroTitle').textContent = 'Where the money goes · ' + yl(i);
    $('heroYears').innerHTML = years.map((y, n) => '<span class="' + (n === k ? 'on' : '') + '">' + String(res.years[y]).slice(-2) + 'E</span>').join('');
    BudgetCharts.cashRiver($('heroRiver'), riverData(i), short);
    $('heroTiles').innerHTML = [
      ['Revenue', short(res.V.sales[i])],
      ['Net profit', short(res.V.npaui[i])],
      ['Cash left', short(res.cf.fcf[i])],
      ['Business value', short(res.dcf.bridge.equity)]
    ].map(t => '<div><small>' + t[0] + '</small><b>' + t[1] + '</b></div>').join('');
  }
  draw();
  $('heroYears').addEventListener('click', e => { const s = e.target.closest('span'); if (!s) return; k = Array.from(s.parentNode.children).indexOf(s); stop(); draw(); });

  // gentle autoplay, off for people who prefer reduced motion, and paused while the tab is hidden
  let timer = null;
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function play() { if (!still && !timer) timer = setInterval(() => { if (document.hidden) return; k = (k + 1) % years.length; draw(); }, 2600); }
  function stop() { clearInterval(timer); timer = null; }
  play();
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(draw, 150); });

  // navigation turns solid once the page scrolls past the top of the hero
  const nav = $('nav');
  const onScroll = () => nav.classList.toggle('solid', window.scrollY > 24);
  onScroll(); window.addEventListener('scroll', onScroll, { passive: true });

  // sections slide in as they come into view; the numbers in the hero count up once
  const countUp = el => {
    const end = +el.dataset.count, t0 = performance.now(), dur = 1200;
    const step = t => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(end * e); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const items = document.querySelectorAll('.rv');
  if (still || !('IntersectionObserver' in window)) items.forEach(el => el.classList.add('in'));
  else {
    const io = new IntersectionObserver(entries => entries.forEach(en => {
      if (!en.isIntersecting) return;
      en.target.classList.add('in');
      en.target.querySelectorAll('[data-count]').forEach(countUp);
      io.unobserve(en.target);
    }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    items.forEach(el => io.observe(el));
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { /* optional */ });
})();
