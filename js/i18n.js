/* Language support (English / Arabic).
   The app is written in English. When Arabic is chosen, the page switches to right-to-left and every piece of
   text the app puts on screen is translated as it appears: a MutationObserver watches the page and swaps
   English text and labels (title, placeholder, aria-label) for their Arabic version from SV_AR (js/i18n-ar.js).
   Longer sentences built from numbers use SVI18n.L(english, arabic) in the code instead.
   Text typed by the user (inputs) and anything inside [data-noi18n] is never touched.
   Loaded in <head>, before the page body, so the page never flashes in the wrong language. */
(function () {
  'use strict';
  var KEY = 'sv:lang';
  var lang = 'en';
  try {
    var saved = localStorage.getItem(KEY);
    lang = saved === 'ar' || saved === 'en' ? saved : /^ar\b/i.test(navigator.language || '') ? 'ar' : 'en';
  } catch (e) { /* storage blocked: English */ }
  var isAr = lang === 'ar';
  var AR = window.SV_AR || { dict: {}, patterns: [] };
  var html = document.documentElement;
  html.lang = lang;
  html.dir = isAr ? 'rtl' : 'ltr';

  var missing = {};
  var hasLatin = /[A-Za-z]/;
  var arabic = /[\u0600-\u06FF]/;

  var plain = /^[\d.,()%+−\-\s]*[AEdxkmMbn]{0,2}$/; // numbers, years like 2030E, 59d, 1.2x, 9.4m: nothing to translate
  /** Arabic for a whole (trimmed) piece of text, or null. Patterns get this function to translate their parts. */
  function lookup(core) {
    core = core.replace(/&amp;/g, '&').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim(); // ignore direction marks
    if (!core || !hasLatin.test(core) || plain.test(core)) return core;
    if (Object.prototype.hasOwnProperty.call(AR.dict, core)) return AR.dict[core];
    for (var k = 0; k < AR.patterns.length; k++) {
      var m = core.match(AR.patterns[k][0]);
      if (m) { var r = AR.patterns[k][1](m, lookup); if (r != null) return r; }
    }
    return null;
  }
  /** Translate one string; returns it unchanged when there is no translation. */
  function t(s) {
    if (!isAr || s == null) return s;
    s = String(s);
    var core = s.trim();
    if (!core || !hasLatin.test(core) || arabic.test(core)) return s; // already Arabic (it may contain EBITDA, PDF…)
    var r = lookup(core);
    if (r == null) { missing[core] = (missing[core] || 0) + 1; return s; }
    var lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    return lead + r + trail;
  }
  /** Pick the English or Arabic version of a sentence built in code. */
  function L(en, ar) { return isAr ? ar : en; }

  var ATTRS = ['title', 'placeholder', 'aria-label', 'aria-valuetext', 'alt', 'content'];
  var SKIP_KIDS = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, CODE: 1, PRE: 1 };
  function doAttrs(el) {
    for (var k = 0; k < ATTRS.length; k++) {
      var a = ATTRS[k];
      if (a === 'content' && (el.nodeName !== 'META' || el.getAttribute('name') !== 'description')) continue;
      var v = el.getAttribute(a);
      if (v && hasLatin.test(v)) { var r = t(v); if (r !== v) el.setAttribute(a, r); }
    }
  }
  function doText(n) {
    var v = n.nodeValue;
    if (v && hasLatin.test(v)) { var r = t(v); if (r !== v) n.nodeValue = r; }
  }
  function blocked(n) {
    var p = n.nodeType === 1 ? n : n.parentNode;
    return p && p.closest && p.closest('[data-noi18n]');
  }
  /** Translate a part of the page (an element or text node and everything inside it). */
  function apply(root) {
    if (!isAr || !root) return;
    if (root.nodeType === 3) { if (!blocked(root) && !(root.parentNode && SKIP_KIDS[root.parentNode.nodeName])) doText(root); return; }
    if (root.nodeType !== 1 || blocked(root)) return;
    doAttrs(root);
    if (SKIP_KIDS[root.nodeName]) return;
    var w = document.createTreeWalker(root, 5 /* elements + text */, {
      acceptNode: function (n) {
        if (n.nodeType === 1) {
          if (n.hasAttribute('data-noi18n')) return 2; // reject with children
          doAttrs(n);
          return SKIP_KIDS[n.nodeName] ? 2 : 3; // skip the element itself, keep walking its children
        }
        return 1;
      }
    });
    var n;
    while ((n = w.nextNode())) doText(n);
  }

  if (isAr) {
    new MutationObserver(function (muts) {
      for (var k = 0; k < muts.length; k++) {
        var m = muts[k];
        if (m.type === 'childList') { for (var j = 0; j < m.addedNodes.length; j++) apply(m.addedNodes[j]); }
        else if (m.type === 'attributes' && !blocked(m.target)) {
          var v = m.target.getAttribute(m.attributeName);
          if (v && hasLatin.test(v)) { var r = t(v); if (r !== v) m.target.setAttribute(m.attributeName, r); }
        }
      }
    }).observe(html, { childList: true, subtree: true, attributes: true, attributeFilter: ATTRS });
    document.addEventListener('DOMContentLoaded', function () { apply(document.documentElement); document.title = t(document.title); });
  }

  function setLang(l) {
    try { localStorage.setItem(KEY, l); } catch (e) { /* ignore */ }
    location.reload();
  }
  // any element with [data-lang-switch] toggles the language
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-lang-switch]');
    if (b) { e.preventDefault(); setLang(isAr ? 'en' : 'ar'); }
  });

  window.SVI18n = { lang: lang, isAr: isAr, t: t, L: L, apply: apply, setLang: setLang, missing: function () { return missing; } };
})();
