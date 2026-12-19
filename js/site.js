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
      if (name) {
        $('ctaMain').textContent = window.SVI18n && SVI18n.isAr ? 'تابع «' + name + '» ←' : 'Continue “' + name + '” →';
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
      { name: 'Investment', value: Math.max(0, -(cf.capex[i] + cf.chgIntang[i])), kind: 'use' },
      { name: 'Working capital', value: Math.max(0, -cf.chgWC[i]), kind: 'use' },
      { name: 'Free cash flow', value: Math.max(0, cf.fcf[i]), kind: 'cash' }
    ].filter(u => u.value > 0.5);
    return {
      revenue: rev,
      flows1: [{ name: 'Cost of sales', value: cogs, kind: 'cost' }, { name: 'Operating costs', value: Math.max(0, rev - cogs - ebitda), kind: 'cost' }, { name: 'EBITDA', value: ebitda, kind: 'cash' }],
      uses
    };
  }

  const years = [];
  for (let i = res.H; i < res.N; i += 2) years.push(i);
  let k = 0;
  function draw() {
    const i = years[k];
    $('heroTitle').textContent = 'Where the money goes · ' + yl(i);
    $('heroYears').innerHTML = years.map((y, n) => '<span class="' + (n === k ? 'on' : '') + '">' + String(res.years[y]).slice(-2) + 'E</span>').join('');
    BudgetCharts.cashRiver($('heroRiver'), riverData(i), short);
    $('heroTiles').innerHTML = [
      ['Revenue', short(res.V.sales[i])],
      ['EBITDA margin', pct(res.ratios.ebitdaPct[i])],
      ['Free cash flow', short(res.cf.fcf[i])],
      ['Cash cycle', Math.round(res.ratios.ccc[i]) + ' days']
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
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { /* optional */ });
})();
