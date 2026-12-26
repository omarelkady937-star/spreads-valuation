/* Dependency-free SVG charts with hover tooltips. Colors come from CSS custom properties. */
(function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  /* pointer events: hover with a mouse, tap/drag with a finger */
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function niceTicks(min, max, count) {
    if (min === max) { max = min + 1; }
    var span = max - min, step = Math.pow(10, Math.floor(Math.log10(span / count)));
    var err = (count * step) / span;
    if (err <= 0.15) step *= 10; else if (err <= 0.35) step *= 5; else if (err <= 0.75) step *= 2;
    var lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
    for (var v = lo; v <= hi + step / 2; v += step) out.push(Math.abs(v) < step / 1e6 ? 0 : v);
    return out;
  }
  function compact(v) {
    var a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e3) return s + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
    return s + Math.round(a);
  }

  function tooltip(host) {
    var t = host.querySelector('.tip');
    if (!t) { t = document.createElement('div'); t.className = 'tip'; host.appendChild(t); }
    return {
      show: function (html, x, y) {
        t.innerHTML = html; t.style.display = 'block';
        var w = t.offsetWidth, hw = host.clientWidth;
        t.style.left = Math.max(4, Math.min(hw - w - 4, x + 12)) + 'px';
        t.style.top = Math.max(4, y - t.offsetHeight - 10) + 'px';
      },
      hide: function () { t.style.display = 'none'; }
    };
  }

  function frame(host, height, pad) {
    host.innerHTML = '';
    var w = Math.max(280, host.clientWidth);
    var svg = el('svg', { width: w, height: height, viewBox: '0 0 ' + w + ' ' + height, role: 'img' }, null);
    host.appendChild(svg);
    return { svg: svg, w: w, h: height, x0: pad.l, x1: w - pad.r, y0: pad.t, y1: height - pad.b };
  }

  function yAxis(f, ticks, y, fmt) {
    ticks.forEach(function (v) {
      var yy = y(v);
      el('line', { x1: f.x0, x2: f.x1, y1: yy, y2: yy, class: v === 0 ? 'axis-base' : 'grid' }, f.svg);
      var t = el('text', { x: f.x0 - 8, y: yy + 4, 'text-anchor': 'end', class: 'tick' }, f.svg);
      t.textContent = (fmt || compact)(v);
    });
  }
  function xLabels(f, labels, xCenter) {
    var every = Math.max(1, Math.ceil(labels.length / Math.floor((f.x1 - f.x0) / 64)));
    labels.forEach(function (l, i) {
      if (i % every) return;
      var t = el('text', { x: xCenter(i), y: f.y1 + 18, 'text-anchor': 'middle', class: 'tick' }, f.svg);
      t.textContent = l;
    });
  }

  /**
   * Stacked area (balances). series: [{name, values, color}], all ≥ 0 expected;
   * negative values are clipped to 0 in the stack but reported in the tooltip.
   */
  function stackedArea(host, labels, series, fmt) {
    var f = frame(host, 280, { l: 56, r: 16, t: 12, b: 28 });
    var n = labels.length;
    var tops = labels.map(function (_, i) {
      var acc = 0; return series.map(function (s) { acc += Math.max(0, s.values[i]); return acc; });
    });
    var maxV = Math.max.apply(null, tops.map(function (t) { return t[t.length - 1]; }).concat([1]));
    var ticks = niceTicks(0, maxV, 5);
    var y = function (v) { return f.y1 - (v / ticks[ticks.length - 1]) * (f.y1 - f.y0); };
    var x = function (i) { return n === 1 ? (f.x0 + f.x1) / 2 : f.x0 + (i / (n - 1)) * (f.x1 - f.x0); };
    yAxis(f, ticks, y);
    xLabels(f, labels, x);
    for (var k = series.length - 1; k >= 0; k--) {
      var up = [], down = [];
      for (var i = 0; i < n; i++) {
        up.push(x(i) + ',' + y(tops[i][k]));
        down.unshift(x(i) + ',' + y(k ? tops[i][k - 1] : 0));
      }
      el('polygon', { points: up.concat(down).join(' '), fill: series[k].color, 'fill-opacity': 0.22 }, f.svg);
      el('polyline', { points: up.join(' '), fill: 'none', stroke: series[k].color, 'stroke-width': 2, 'stroke-linejoin': 'round' }, f.svg);
    }
    // hover crosshair
    var tip = tooltip(host);
    var cross = el('line', { y1: f.y0, y2: f.y1, class: 'crosshair', visibility: 'hidden' }, f.svg);
    var dots = series.map(function (s) { return el('circle', { r: 4, fill: s.color, stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' }, f.svg); });
    var hit = el('rect', { x: f.x0, y: f.y0, width: f.x1 - f.x0, height: f.y1 - f.y0, fill: 'transparent' }, f.svg);
    hit.addEventListener('pointermove', function (ev) {
      var r = f.svg.getBoundingClientRect(), px = ev.clientX - r.left;
      var i = Math.max(0, Math.min(n - 1, Math.round(((px - f.x0) / (f.x1 - f.x0)) * (n - 1))));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      dots.forEach(function (d, k) { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(tops[i][k])); d.setAttribute('visibility', 'visible'); });
      var total = 0, rows = series.map(function (s) {
        total += s.values[i];
        return '<div class="tip-row"><i style="background:' + s.color + '"></i>' + s.name + '<b>' + fmt(s.values[i]) + '</b></div>';
      }).reverse().join('');
      tip.show('<div class="tip-h">' + labels[i] + '</div>' + rows + '<div class="tip-row tip-total">Total<b>' + fmt(total) + '</b></div>', x(i), y(tops[i][series.length - 1]));
    });
    hit.addEventListener('pointerleave', function () {
      tip.hide(); cross.setAttribute('visibility', 'hidden');
      dots.forEach(function (d) { d.setAttribute('visibility', 'hidden'); });
    });
  }

  /** Bars around a zero baseline; positive and negative get different colors. */
  function divergingBars(host, labels, values, fmt, colors, detail) {
    var f = frame(host, 240, { l: 56, r: 16, t: 12, b: 28 });
    var n = labels.length;
    var lo = Math.min(0, Math.min.apply(null, values)), hi = Math.max(0, Math.max.apply(null, values));
    var ticks = niceTicks(lo, hi, 5);
    var tMin = ticks[0], tMax = ticks[ticks.length - 1];
    var y = function (v) { return f.y1 - ((v - tMin) / (tMax - tMin)) * (f.y1 - f.y0); };
    var slot = (f.x1 - f.x0) / n, bw = Math.max(1, Math.min(28, slot - 2));
    var xc = function (i) { return f.x0 + slot * (i + 0.5); };
    yAxis(f, ticks, y);
    xLabels(f, labels, xc);
    var tip = tooltip(host), bars = [];
    values.forEach(function (v, i) {
      var top = y(Math.max(v, 0)), bot = y(Math.min(v, 0)), h = Math.max(1, bot - top);
      var rr = Math.min(4, bw / 2, h / 2);
      var b = el('path', { d: roundedBar(xc(i) - bw / 2, top, bw, h, rr, v >= 0), fill: v >= 0 ? colors.pos : colors.neg }, f.svg);
      bars.push(b);
    });
    var hit = el('rect', { x: f.x0, y: f.y0, width: f.x1 - f.x0, height: f.y1 - f.y0, fill: 'transparent' }, f.svg);
    hit.addEventListener('pointermove', function (ev) {
      var r = f.svg.getBoundingClientRect();
      var i = Math.max(0, Math.min(n - 1, Math.floor((ev.clientX - r.left - f.x0) / slot)));
      bars.forEach(function (b, k) { b.setAttribute('opacity', k === i ? 1 : 0.45); });
      tip.show('<div class="tip-h">' + labels[i] + '</div>' + (detail ? detail(i) : '<div class="tip-row">Value<b>' + fmt(values[i]) + '</b></div>'), xc(i), y(Math.max(values[i], 0)));
    });
    hit.addEventListener('pointerleave', function () { tip.hide(); bars.forEach(function (b) { b.setAttribute('opacity', 1); }); });
  }

  // Bar with 4px rounding on the data end only (away from the baseline).
  function roundedBar(x, y, w, h, r, up) {
    if (up) return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z';
    return 'M' + x + ',' + y + 'V' + (y + h - r) + 'Q' + x + ',' + (y + h) + ' ' + (x + r) + ',' + (y + h) + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + (y + h) + ' ' + (x + w) + ',' + (y + h - r) + 'V' + y + 'Z';
  }
  function roundedHBar(x, y, w, h, r) {
    return 'M' + x + ',' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h - r) + 'Q' + (x + w) + ',' + (y + h) + ' ' + (x + w - r) + ',' + (y + h) + 'H' + x + 'Z';
  }

  /** Horizontal bars, sorted descending, value labels at bar end. items: [{label, value, note}] */
  function hBars(host, items, fmt, color) {
    items = items.slice().sort(function (a, b) { return b.value - a.value; });
    var rowH = 30, h = Math.max(60, items.length * rowH + 8);
    var labelW = Math.min(150, Math.max(80, Math.max.apply(null, items.map(function (i) { return i.label.length; }).concat([4])) * 7.2));
    var f = frame(host, h, { l: labelW + 8, r: 84, t: 4, b: 4 });
    var maxV = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    var tip = tooltip(host);
    items.forEach(function (it, k) {
      var yy = f.y0 + k * rowH, bh = 18, w = Math.max(1, (Math.max(0, it.value) / maxV) * (f.x1 - f.x0));
      var lt = el('text', { x: f.x0 - 8, y: yy + bh / 2 + 4, 'text-anchor': 'end', class: 'tick label' }, f.svg);
      lt.textContent = it.label;
      el('path', { d: roundedHBar(f.x0, yy, w, bh, Math.min(4, w / 2)), fill: color }, f.svg);
      var vt = el('text', { x: f.x0 + w + 6, y: yy + bh / 2 + 4, class: 'tick value' }, f.svg);
      vt.textContent = fmt(it.value);
      var hit = el('rect', { x: 0, y: yy - 4, width: f.w, height: rowH, fill: 'transparent' }, f.svg);
      hit.addEventListener('pointermove', function () {
        tip.show('<div class="tip-h">' + it.label + '</div>' + (it.note || ''), f.x0 + w, yy);
      });
      hit.addEventListener('pointerleave', tip.hide);
    });
  }

  /** Grouped vertical bars; bars before `divider` (historical years) are drawn lighter. series: [{name, values, color}] */
  function groupedBars(host, labels, series, fmt, divider) {
    var f = frame(host, 260, { l: 60, r: 16, t: 18, b: 28 });
    var n = labels.length, all = [];
    series.forEach(function (s) { all = all.concat(s.values.filter(isFinite)); });
    var lo = Math.min(0, Math.min.apply(null, all.concat([0]))), hi = Math.max(0, Math.max.apply(null, all.concat([1])));
    var ticks = niceTicks(lo, hi, 5), tMin = ticks[0], tMax = ticks[ticks.length - 1];
    var y = function (v) { return f.y1 - ((v - tMin) / (tMax - tMin)) * (f.y1 - f.y0); };
    var slot = (f.x1 - f.x0) / n, gap = 2, bw = Math.max(2, Math.min(22, (slot - 8) / series.length - gap));
    var xc = function (i) { return f.x0 + slot * (i + 0.5); };
    yAxis(f, ticks, y);
    xLabels(f, labels, xc);
    if (divider > 0 && divider < n) {
      var dx = f.x0 + slot * divider;
      el('line', { x1: dx, x2: dx, y1: f.y0 - 10, y2: f.y1, class: 'axis-base', 'stroke-dasharray': '4 4' }, f.svg);
      var t1 = el('text', { x: dx - 6, y: f.y0 - 4, 'text-anchor': 'end', class: 'tick' }, f.svg); t1.textContent = 'Historical';
      var t2 = el('text', { x: dx + 6, y: f.y0 - 4, class: 'tick' }, f.svg); t2.textContent = 'Projected';
    }
    var groupW = series.length * (bw + gap) - gap, marks = [];
    labels.forEach(function (_, i) {
      series.forEach(function (s, k) {
        var v = s.values[i]; if (!isFinite(v)) return;
        var x = xc(i) - groupW / 2 + k * (bw + gap);
        var top = y(Math.max(v, 0)), h = Math.max(1, y(Math.min(v, 0)) - top);
        var m = el('path', { d: roundedBar(x, top, bw, h, Math.min(4, bw / 2, h / 2), v >= 0), fill: s.color }, f.svg);
        if (divider > 0 && i < divider) m.setAttribute('fill-opacity', 0.5);
        marks.push({ el: m, i: i });
      });
    });
    var tip = tooltip(host);
    var hit = el('rect', { x: f.x0, y: f.y0, width: f.x1 - f.x0, height: f.y1 - f.y0, fill: 'transparent' }, f.svg);
    hit.addEventListener('pointermove', function (ev) {
      var r = f.svg.getBoundingClientRect();
      var i = Math.max(0, Math.min(n - 1, Math.floor((ev.clientX - r.left - f.x0) / slot)));
      marks.forEach(function (m) { m.el.setAttribute('opacity', m.i === i ? 1 : 0.4); });
      tip.show('<div class="tip-h">' + labels[i] + (divider > 0 ? (i < divider ? ' · historical' : ' · projected') : '') + '</div>' + series.map(function (s) {
        return '<div class="tip-row"><i style="background:' + s.color + '"></i>' + s.name + '<b>' + fmt(s.values[i]) + '</b></div>';
      }).join(''), xc(i), y(hi));
    });
    hit.addEventListener('pointerleave', function () { tip.hide(); marks.forEach(function (m) { m.el.setAttribute('opacity', 1); }); });
  }

  // Touch screens: a tap gives no "move" event, so replay it as one to show the tooltip under the finger.
  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' || !e.target.closest || !e.target.closest('.chart svg')) return;
      e.target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType }));
    });
  }

  /**
   * Cash river: revenue on the left splits into cost of sales, operating costs and EBITDA; EBITDA then splits
   * into its uses (tax, interest, investment, working capital) and what is left as free cash flow.
   * d = { revenue, flows1: [{ name, value, kind }], uses: [{ name, value, kind }], note }
   * kind: 'in' | 'cost' | 'cash' | 'use'. Ribbon widths are proportional to value; labels show the real figures.
   */
  function cashRiver(host, d, fmt) {
    var W = Math.max(300, host.clientWidth), narrow = W < 560;
    var H = narrow ? 230 : 250, labelW = narrow ? 128 : 170, bw = 8;
    host.innerHTML = '';
    var svg = el('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img', class: 'river' + (narrow ? ' narrow' : '') }, null);
    host.appendChild(svg);
    var t = el('title', {}, svg); t.textContent = 'Where revenue goes: ' + d.flows1.concat(d.uses).map(function (f) { return f.name + ' ' + fmt(f.value); }).join(', ');
    var x0 = 0, x2 = W - labelW - bw, x1 = Math.round(x2 * (narrow ? 0.46 : 0.42));
    var gap = 7, top = 8, usable = H - top * 2;
    var total = Math.max(1, d.revenue);
    var scale1 = (usable - gap * (d.flows1.length - 1)) / total;
    function ribbon(xa, ya0, ya1, xb, yb0, yb1, cls, name, value) {
      var mx = (xa + xb) / 2;
      var p = 'M' + xa + ' ' + ya0 + ' C' + mx + ' ' + ya0 + ' ' + mx + ' ' + yb0 + ' ' + xb + ' ' + yb0 +
        ' L' + xb + ' ' + yb1 + ' C' + mx + ' ' + yb1 + ' ' + mx + ' ' + ya1 + ' ' + xa + ' ' + ya1 + ' Z';
      var r = el('path', { d: p, class: 'rb rb-' + cls }, svg);
      var tt = el('title', {}, r); tt.textContent = name + ': ' + fmt(value);
    }
    function label(x, y, name, value, cls, anchor) {
      var g = el('text', { x: x, y: y, class: 'rl ' + (cls || ''), 'text-anchor': anchor || 'start' }, svg);
      var a = el('tspan', { class: 'rl-n' }, g); a.textContent = name + ' ';
      var b = el('tspan', { class: 'rl-v' }, g); b.textContent = '⁦' + fmt(value) + '⁩'; // isolated so Arabic names keep the number on the right
    }
    // left node
    var revH = d.revenue * scale1 + gap * (d.flows1.length - 1);
    el('rect', { x: x0, y: top, width: bw, height: revH, rx: 3, class: 'rn rn-in' }, svg);
    // stage 1
    var ya = top, yb = top, cash = null;
    d.flows1.forEach(function (f) {
      var h = Math.max(1, f.value * scale1);
      ribbon(x0 + bw, ya, ya + h, x1, yb, yb + h, f.kind, f.name, f.value);
      el('rect', { x: x1, y: yb, width: bw, height: h, rx: 3, class: 'rn rn-' + f.kind }, svg);
      if (f.kind === 'cash') cash = { y0: yb, y1: yb + h, value: f.value, name: f.name };
      else if (narrow) label(x0 + bw + 8, Math.max(yb + h / 2 + 4, top + 34), f.name, f.value, 'rl-mid');
      else label(x1 - 8, yb + h / 2 + 4, f.name, f.value, 'rl-mid', 'end');
      ya += h; yb += h + gap;
    });
    label(x0 + bw + 8, top + 16, d.inName || 'Revenue', d.revenue, 'rl-in');
    // stage 2
    if (cash && d.uses.length) {
      var sum = d.uses.reduce(function (s, u) { return s + u.value; }, 0) || 1;
      var ch = cash.y1 - cash.y0;
      // each use gets a slot tall enough for its label, so small streams never overlap
      var hs = d.uses.map(function (u) { return Math.max(1.5, u.value / sum * ch); });
      var slots = hs.map(function (h) { return Math.max(h + 6, 19); });
      var need = slots.reduce(function (a, b) { return a + b; }, 0) - 6;
      var startY = Math.max(top, Math.min(H - top - need, (cash.y0 + cash.y1) / 2 - need / 2));
      var ca = cash.y0, cb = startY;
      d.uses.forEach(function (u, k) {
        var h = hs[k], yb0 = cb + (slots[k] - 6 - h) / 2;
        ribbon(x1 + bw, ca, ca + h, x2, yb0, yb0 + h, u.kind, u.name, u.value);
        el('rect', { x: x2, y: yb0, width: bw, height: h, rx: 3, class: 'rn rn-' + u.kind }, svg);
        label(x2 + bw + 8, yb0 + h / 2 + 4, u.name, u.value, u.kind === 'cash' ? 'rl-cash' : '');
        ca += h; cb += slots[k];
      });
      label(x1 + bw + 8, narrow ? Math.min(cash.y1 - 6, (cash.y0 + cash.y1) / 2 + 16) : cash.y0 - 6 < 14 ? cash.y1 + 14 : cash.y0 - 6, cash.name, cash.value, 'rl-cash');
    }
    if (d.note) { var n = el('text', { x: W - 4, y: H - 4, 'text-anchor': 'end', class: 'rl rl-note' }, svg); n.textContent = d.note; }
  }

  /** Small inline trend line as an SVG string. Values before `split` are actual years (drawn lighter). */
  function spark(values, split, w, h) {
    w = w || 84; h = h || 22;
    var v = values.filter(isFinite); if (v.length < 2) return '';
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), sp = hi - lo || 1, n = values.length;
    var pt = function (x, i) { return (i / (n - 1) * (w - 4) + 2).toFixed(1) + ',' + (h - 2 - (x - lo) / sp * (h - 4)).toFixed(1); };
    var a = [], b = [];
    values.forEach(function (x, i) { if (!isFinite(x)) return; if (i < split) a.push(pt(x, i)); if (i >= split - 1) b.push(pt(x, i)); });
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      (a.length > 1 ? '<polyline points="' + a.join(' ') + '" class="sp-a"/>' : '') + '<polyline points="' + b.join(' ') + '" class="sp-e"/></svg>';
  }

  /** One value through the years, filled below. Past years grey, forecast in color; the chosen year has a marker. o: {split, focus, color, past, fmt, names, pick} */
  function trendArea(host, labels, values, o) {
    var f = frame(host, 170, { l: 46, r: 14, t: 12, b: 26 }), n = labels.length, s = Math.max(1, o.split);
    var ticks = niceTicks(Math.min.apply(null, values.concat(0)), Math.max.apply(null, values.concat(1)), 3), lo = ticks[0], hi = ticks[ticks.length - 1];
    var y = function (v) { return f.y1 - (v - lo) / (hi - lo) * (f.y1 - f.y0); };
    var x = function (i) { return n === 1 ? (f.x0 + f.x1) / 2 : f.x0 + 14 + i / (n - 1) * (f.x1 - f.x0 - 28); };
    yAxis(f, ticks, y); xLabels(f, labels, x);
    var part = function (a, b, color) {
      if (b <= a) return;
      var up = []; for (var i = a; i <= b; i++) up.push(x(i) + ',' + y(values[i]));
      el('polygon', { points: up.concat([x(b) + ',' + y(Math.max(0, lo)), x(a) + ',' + y(Math.max(0, lo))]).join(' '), fill: color, 'fill-opacity': 0.16 }, f.svg);
      el('polyline', { points: up.join(' '), fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, f.svg);
    };
    part(0, Math.min(n, s) - 1, o.past); part(s - 1, n - 1, o.color);
    values.forEach(function (v, i) {
      var on = i === o.focus, col = i < s ? o.past : o.color;
      el('circle', { cx: x(i), cy: y(v), r: on ? 6 : 3.5, fill: on ? col : 'var(--surface)', stroke: on ? 'var(--surface)' : col, 'stroke-width': 2 }, f.svg);
    });
    yearHits(host, f, labels, x, function (i) { return [y(values[i]), '<div class="tip-row"><i style="background:' + (i < s ? o.past : o.color) + '"></i>' + (i < s ? o.names[0] : o.names[1]) + '<b>' + o.fmt(values[i]) + '</b></div>']; }, o.pick);
    var lg = document.createElement('div'); lg.className = 'legend';
    lg.innerHTML = '<span><i style="background:' + o.past + '"></i>' + o.names[0] + '</span><span><i style="background:' + o.color + '"></i>' + o.names[1] + '</span>';
    host.appendChild(lg);
  }
  /** Invisible column per year: hover shows the figure, a click chooses the year. */
  function yearHits(host, f, labels, x, info, pick) {
    var tip = tooltip(host), w = (f.x1 - f.x0) / labels.length;
    labels.forEach(function (l, i) {
      var r = el('rect', { x: x(i) - w / 2, y: 0, width: w, height: f.h, fill: 'transparent', style: pick ? 'cursor:pointer' : '' }, f.svg);
      r.addEventListener('pointermove', function () { var a = info(i); tip.show('<div class="tip-h">' + l + '</div>' + a[1], x(i), a[0]); });
      r.addEventListener('pointerleave', tip.hide);
      if (pick) r.addEventListener('click', function () { pick(i); });
    });
  }
  /** Small bars, one per year; the chosen year is solid, the others pale. */
  function miniBars(host, labels, values, o) {
    var f = frame(host, 96, { l: 2, r: 2, t: 8, b: 20 }), n = labels.length, vals = values.map(function (v) { return isFinite(v) ? v : 0; });
    f.svg.setAttribute('width', host.clientWidth); f.svg.setAttribute('viewBox', '0 0 ' + host.clientWidth + ' 96'); f.x1 = host.clientWidth - 2; f.w = host.clientWidth;
    var hi = Math.max.apply(null, vals.concat(0)), lo = Math.min.apply(null, vals.concat(0)), sp = hi - lo || 1, slot = (f.x1 - f.x0) / n, bw = Math.min(26, slot * 0.6);
    var y = function (v) { return f.y1 - (v - lo) / sp * (f.y1 - f.y0); }, x = function (i) { return f.x0 + slot * (i + 0.5); };
    vals.forEach(function (v, i) {
      var h = Math.max(1.5, Math.abs(y(v) - y(0)));
      el('rect', { x: x(i) - bw / 2, y: v >= 0 ? y(0) - h : y(0), width: bw, height: h, rx: Math.min(4, bw / 3, h / 2), fill: v < 0 ? o.neg : o.color, 'fill-opacity': i === o.focus ? 1 : 0.32 }, f.svg);
      if (i === o.focus || (n * 30 < f.w && n < 7)) { var t = el('text', { x: Math.max(14, Math.min(f.w - 14, x(i))), y: 92, 'text-anchor': 'middle', class: 'tick' }, f.svg); t.textContent = labels[i]; }
    });
    yearHits(host, f, labels, x, function (i) { return [Math.min(y(vals[i]), 60), '<div class="tip-row"><b>' + o.fmt(values[i]) + '</b></div>']; }, o.pick);
  }
  /** Ring with the total in the middle and a list of shares beside it. items: [{name, value}], largest first. */
  function ring(host, items, o) {
    host.innerHTML = '';
    var list = items.slice(0, 5), rest = items.slice(5), sum = items.reduce(function (a, x) { return a + x.value; }, 0);
    if (rest.length) list.push({ name: o.words.others(rest.length), value: rest.reduce(function (a, x) { return a + x.value; }, 0) });
    if (!(sum > 0)) return;
    var svg = el('svg', { viewBox: '0 0 160 160', class: 'ring-s', role: 'img', 'aria-label': o.words.total + ' ' + o.total }, null), R = 62, len = 2 * Math.PI * R, at = 0;
    host.appendChild(svg);
    list.forEach(function (x, i) {
      var p = x.value / sum * len, gap = list.length > 1 ? Math.min(2, p / 3) : 0;
      el('circle', { cx: 80, cy: 80, r: R, fill: 'none', stroke: o.colors[i % o.colors.length], 'stroke-width': 26, 'stroke-dasharray': Math.max(0.5, p - gap) + ' ' + len, 'stroke-dashoffset': -at, transform: 'rotate(-90 80 80)' }, svg);
      at += p;
    });
    var a = el('text', { x: 80, y: 74, 'text-anchor': 'middle', class: 'ring-t' }, svg), b = el('text', { x: 80, y: 93, 'text-anchor': 'middle', class: 'ring-v' }, svg);
    a.textContent = o.words.total; b.textContent = o.total;
    var ul = document.createElement('ul'); host.appendChild(ul);
    list.forEach(function (x, i) {
      var li = document.createElement('li'), m = document.createElement('i'), s = document.createElement('span'), v = document.createElement('b'), pc = x.value / sum * 100;
      m.style.background = o.colors[i % o.colors.length]; s.textContent = x.name; v.textContent = pc > 0 && pc < 1 ? '<1%' : Math.round(pc) + '%'; li.title = o.fmt(x.value);
      li.appendChild(m); li.appendChild(s); li.appendChild(v); ul.appendChild(li);
    });
  }

  root.BudgetCharts = { trendArea: trendArea, miniBars: miniBars, ring: ring, stackedArea: stackedArea, divergingBars: divergingBars, hBars: hBars, groupedBars: groupedBars, cashRiver: cashRiver, spark: spark };
})(typeof self !== 'undefined' ? self : this);
