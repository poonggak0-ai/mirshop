/* Mirshop static site (GitHub Pages) — client-side category / search / sort filtering with no server.
 * Loaded only in the static build (after store.js). Inactive on the Render server app.
 */
(function () {
  'use strict';

  var staticMeta = document.querySelector('meta[name="mirshop-static"]');
  if (!staticMeta || staticMeta.getAttribute('content') !== '1') return;

  var cfgEl = document.getElementById('mirshop-static-config');
  if (!cfgEl) return; // only the home page carries the catalogue filter config

  var CFG = {};
  try { CFG = JSON.parse(cfgEl.textContent || '{}'); } catch (e) { return; }

  var BASE = CFG.base || '';
  var PAGE_LANG = CFG.lang || ((document.documentElement.lang || 'ko').toLowerCase().indexOf('en') === 0 ? 'en' : 'ko');
  var CATS = CFG.categories || {};
  var I18N = CFG.i18n || {};

  var catalog = document.getElementById('catalog');
  if (!catalog || !document.body.classList.contains('home')) return;

  var cards = Array.prototype.slice.call(catalog.querySelectorAll('.product-card'));
  var grid = catalog.querySelector('.product-grid');
  var tabs = Array.prototype.slice.call(catalog.querySelectorAll('.tabs .tab'));
  var quickPills = Array.prototype.slice.call(document.querySelectorAll('.quick-pill'));
  var catBar = Array.prototype.slice.call(document.querySelectorAll('.cat-bar__item'));
  var resultsCount = document.querySelector('[data-results-count]');
  var searchEmpty = document.querySelector('[data-search-empty]');
  var emptyQ = searchEmpty ? searchEmpty.querySelector('[data-search-empty-q]') : null;
  var picksSection = document.getElementById('picks');
  var guideSection = document.getElementById('guide');
  var headForm = document.querySelector('[data-head-search]');
  var headInput = document.querySelector('[data-head-search-input]');
  var headClear = headForm ? headForm.querySelector('[data-head-search-clear]') : null;
  var clearButtons = Array.prototype.slice.call(document.querySelectorAll('[data-head-search-clear]'));
  var boxInput = catalog.querySelector('.searchbox input[name="q"]');
  var toolbar = catalog.querySelector('.toolbar');
  var sortSelect = catalog.querySelector('select[name="sort"]');
  var langSw = document.querySelector('a.lang-switch');
  var baseText = resultsCount ? resultsCount.textContent.replace(/\s+/g, ' ').trim() : '';

  var state = { category: '', q: '', sort: 'newest' };
  var typeTimer = null;

  function fmt(tmpl, values) {
    var out = String(tmpl || '');
    Object.keys(values).forEach(function (k) {
      out = out.split('{' + k + '}').join(String(values[k]));
    });
    return out;
  }

  function cleanState() {
    if (state.category && !Object.prototype.hasOwnProperty.call(CATS, state.category)) state.category = '';
    if (['newest', 'price_asc', 'price_desc'].indexOf(state.sort) === -1) state.sort = 'newest';
    state.q = (state.q || '').trim();
  }

  function queryString() {
    var sp = new URLSearchParams();
    if (state.category) sp.set('category', state.category);
    if (state.q) sp.set('q', state.q);
    if (state.sort && state.sort !== 'newest') sp.set('sort', state.sort);
    var s = sp.toString();
    return s ? '?' + s : '';
  }

  function counterpartPath() {
    var cur = window.location.pathname;
    if (PAGE_LANG === 'en') {
      var back = cur.replace(BASE + '/en/', BASE + '/');
      return back === cur ? BASE + '/' : back;
    }
    if (cur === BASE + '/' || cur === BASE) return BASE + '/en/';
    return BASE + '/en' + cur.slice(BASE.length);
  }

  function scrollToCatalog() {
    if (catalog && typeof catalog.scrollIntoView === 'function') {
      catalog.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function ensureClearLink(filtering) {
    if (!resultsCount || !resultsCount.parentNode) return;
    var head = resultsCount.parentNode;
    var link = head.querySelector('a.link-reset');
    if (!link) {
      link = document.createElement('a');
      link.className = 'link-reset';
      link.href = BASE + '/#catalog';
      link.textContent = I18N.clear || 'Clear filters';
      link.setAttribute('data-static-clear', '');
      head.appendChild(link);
    }
    if (filtering) link.removeAttribute('hidden'); else link.setAttribute('hidden', '');
  }

  function apply(mode, hashOverride) {
    cleanState();
    var tokens = state.q ? state.q.toLowerCase().split(/\s+/).filter(Boolean) : [];
    var filtering = !!(state.category || tokens.length);
    var matches = 0;

    // Keep the DOM order: newest = original server order, price sorts by the USD-normalised data-price.
    var sorted = cards.slice();
    sorted.sort(function (a, b) {
      if (state.sort !== 'newest') {
        var pa = parseFloat(a.getAttribute('data-price') || '0') || 0;
        var pb = parseFloat(b.getAttribute('data-price') || '0') || 0;
        if (pa !== pb) return state.sort === 'price_asc' ? pa - pb : pb - pa;
      }
      return (parseInt(a.getAttribute('data-order') || '0', 10) || 0) - (parseInt(b.getAttribute('data-order') || '0', 10) || 0);
    });
    if (grid) sorted.forEach(function (c) { grid.appendChild(c); });

    cards.forEach(function (card) {
      var cat = card.getAttribute('data-category') || '';
      var hay = (card.getAttribute('data-search') || '').toLowerCase();
      var show = (!state.category || cat === state.category) &&
        tokens.every(function (t) { return hay.indexOf(t) !== -1; });
      card.hidden = !show;
      if (show) matches += 1;
    });

    if (resultsCount) {
      if (!filtering) {
        resultsCount.textContent = baseText;
      } else {
        resultsCount.textContent = '';
        if (tokens.length) {
          var qSpan = document.createElement('span');
          qSpan.className = 'results-count__q';
          qSpan.textContent = fmt(I18N.forQ || '“{q}”', { q: state.q });
          resultsCount.appendChild(qSpan);
          resultsCount.appendChild(document.createTextNode(' · '));
        }
        resultsCount.appendChild(document.createTextNode(
          fmt(matches === 1 ? (I18N.countOne || '{n}') : (I18N.count || '{n}'), { n: matches })
        ));
        if (state.category && CATS[state.category]) {
          resultsCount.appendChild(document.createTextNode(' · ' + CATS[state.category].name));
        }
      }
    }
    ensureClearLink(filtering);

    if (searchEmpty) {
      var emptyNow = filtering && matches === 0;
      searchEmpty.hidden = !emptyNow;
      if (emptyQ) emptyQ.textContent = emptyNow && state.q ? '“' + state.q + '”' : '';
    }
    if (picksSection) picksSection.classList.toggle('is-search-hidden', filtering);
    if (guideSection) guideSection.classList.toggle('is-search-hidden', filtering);

    tabs.forEach(function (tab) {
      var cat = '';
      try { cat = new URL(tab.getAttribute('href') || '', window.location.href).searchParams.get('category') || ''; } catch (e) {}
      var on = cat === state.category;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    quickPills.forEach(function (pill) {
      var cat = '';
      try { cat = new URL(pill.getAttribute('href') || '', window.location.href).searchParams.get('category') || ''; } catch (e) {}
      pill.classList.toggle('is-active', !!cat && cat === state.category);
    });
    catBar.forEach(function (item) {
      if (item.classList.contains('cat-bar__item--guide')) return;
      var cat = '';
      try { cat = new URL(item.getAttribute('href') || '', window.location.href).searchParams.get('category') || ''; } catch (e) {}
      item.classList.toggle('is-active', state.category ? cat === state.category : cat === '');
    });

    if (headInput && document.activeElement !== headInput) headInput.value = state.q;
    if (boxInput && document.activeElement !== boxInput) boxInput.value = state.q;
    if (headClear) headClear.hidden = !(headInput && headInput.value.length > 0);
    if (sortSelect) sortSelect.value = state.sort;

    var qs = queryString();
    if (langSw) langSw.href = counterpartPath() + qs;

    if (mode) {
      var hash = hashOverride !== undefined ? hashOverride : (window.location.hash || '');
      try {
        window.history[mode === 'push' ? 'pushState' : 'replaceState'](
          { mirshopStatic: true }, '', window.location.pathname + qs + hash
        );
      } catch (e) { /* file:// or sandboxed */ }
    }
  }

  function parseFromLocation() {
    var sp = new URLSearchParams(window.location.search);
    state.category = sp.get('category') || '';
    state.q = (sp.get('q') || '').trim();
    state.sort = sp.get('sort') || 'newest';
    cleanState();
  }

  // Old-style ?lang=en / ?lang=ko links (e.g. from the Render site): jump to the matching static tree.
  (function handleLangParam() {
    var sp = new URLSearchParams(window.location.search);
    var qLang = sp.get('lang');
    if (qLang && qLang !== PAGE_LANG && (qLang === 'ko' || qLang === 'en')) {
      sp.delete('lang');
      var s = sp.toString();
      window.location.replace(counterpartPath() + (s ? '?' + s : '') + (window.location.hash || ''));
      return;
    }
  })();

  // Same-page links (category tabs, quick icons, header category bar, footer categories): filter in place.
  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    var a = event.target.closest ? event.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('data-wishlist-filter')) return;
    var url;
    try { url = new URL(a.getAttribute('href'), window.location.href); } catch (e) { return; }
    if (url.origin !== window.location.origin) return;
    var here = window.location.pathname.replace(/index\.html$/, '');
    var there = url.pathname.replace(/index\.html$/, '');
    if (there !== here) return;
    event.preventDefault();
    state.category = url.searchParams.get('category') || '';
    state.q = (url.searchParams.get('q') || '').trim();
    state.sort = url.searchParams.get('sort') || 'newest';
    apply('push', url.hash || '');
    if (url.hash === '#catalog' || a.closest('.tabs, .cat-bar, .quick-bar')) scrollToCatalog();
  });

  document.addEventListener('click', function (event) {
    var clear = event.target.closest ? event.target.closest('[data-head-search-clear], [data-static-clear]') : null;
    if (!clear) return;
    event.preventDefault();
    if (clear === headClear) {
      // Header × only empties the search box; category & sort stay.
      state.q = '';
      if (headInput) headInput.value = '';
      apply('push');
      if (headInput && typeof headInput.focus === 'function') headInput.focus();
      return;
    }
    state.q = '';
    state.category = '';
    state.sort = 'newest';
    if (headInput) headInput.value = '';
    if (boxInput) boxInput.value = '';
    apply('push', '');
  });

  if (headForm) {
    headForm.addEventListener('submit', function (event) {
      event.preventDefault();
      state.q = headInput ? headInput.value.trim() : state.q;
      apply('push', '#catalog');
      scrollToCatalog();
    });
  }
  if (toolbar) {
    toolbar.addEventListener('submit', function (event) {
      event.preventDefault();
      state.q = boxInput ? boxInput.value.trim() : state.q;
      apply('push', '#catalog');
      scrollToCatalog();
    });
  }
  function onType(input) {
    return function () {
      state.q = input.value.trim();
      if (typeTimer) clearTimeout(typeTimer);
      typeTimer = setTimeout(function () {
        typeTimer = null;
        apply('replace');
      }, 70);
    };
  }
  if (headInput) headInput.addEventListener('input', onType(headInput));
  if (boxInput) boxInput.addEventListener('input', onType(boxInput));
  if (sortSelect) {
    sortSelect.addEventListener('change', function () {
      state.sort = sortSelect.value;
      apply('push');
    });
  }

  window.addEventListener('popstate', function () {
    parseFromLocation();
    apply(null);
  });

  parseFromLocation();
  apply(null);
})();
