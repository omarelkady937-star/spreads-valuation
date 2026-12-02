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

  root.BudgetCharts = { stackedArea: stackedArea, divergingBars: divergingBars, hBars: hBars, groupedBars: groupedBars };
})(typeof self !== 'undefined' ? self : this);
