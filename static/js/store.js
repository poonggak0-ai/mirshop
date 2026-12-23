/* Mirshop Store — storefront behaviour (no dependencies, no CDN) */
(function () {
  'use strict';

  var lang = (document.documentElement.lang || 'ko').toLowerCase().indexOf('en') === 0 ? 'en' : 'ko';
  var TXT = lang === 'en'
    ? { add: 'Add to wishlist', remove: 'Remove from wishlist', buyNow: 'Buy now' }
    : { add: '찜하기', remove: '찜 해제', buyNow: '바로 구매하기' };

  // GitHub Pages static build: <meta name="mirshop-base" content="/mirshop"> + mirshop-static=1.
  // On the Render server both are empty, so every URL below stays exactly as before.
  var baseMeta = document.querySelector('meta[name="mirshop-base"]');
  var BASE = (baseMeta && baseMeta.getAttribute('content')) || '';
  var staticMeta = document.querySelector('meta[name="mirshop-static"]');
  var STATIC_MODE = !!(staticMeta && staticMeta.getAttribute('content') === '1');
  var STATIC_LANG_PREFIX = STATIC_MODE && lang === 'en' ? '/en' : '';

  // ---------------------------------------------------------------- GA4 conversion events
  // gtag() is defined by the inline snippet in base.html (storefront only; /admin is not tracked).
  function trackEvent(name, params) {
    if (typeof window.gtag !== 'function') return;
    try { window.gtag('event', name, params || {}); } catch (e) { /* ignore */ }
  }

  // Delegated so both the detail-page buy box and the quick-view dialog buttons are covered.
  document.addEventListener('click', function (event) {
    var link = event.target.closest ? event.target.closest('a[data-affiliate-click], a[data-buy-click]') : null;
    if (!link) return;
    var slug = link.getAttribute('data-product-slug') || '';
    if (link.hasAttribute('data-affiliate-click')) {
      trackEvent('affiliate_click', { product_slug: slug, link_url: link.href || link.getAttribute('href') || '' });
    } else if (link.hasAttribute('data-buy-click')) {
      trackEvent('buy_button_click', { product_slug: slug });
    }
  });

  // Build the Gumroad 1-page checkout URL for a product link.
  // overlay=true  → Gumroad renders its checkout page for embedding (same endpoint gumroad.js uses)
  // wanted=true   → skip the product page and show the checkout form directly
  function gumroadCheckoutUrl(raw, overlay) {
    if (!raw) return '';
    try {
      var u = new URL(raw, window.location.href);
      if (u.protocol !== 'https:') return '';
      var host = u.hostname.toLowerCase();
      var isGumroad = host === 'gumroad.com' || (host.length > 12 && host.slice(-12) === '.gumroad.com');
      var isGumCo = host === 'gum.co' || (host.length > 7 && host.slice(-7) === '.gum.co');
      if (!isGumroad && !isGumCo) return '';
      if (isGumroad && u.pathname.indexOf('/l/') !== 0) return '';
      try {
        var ref = new URLSearchParams(window.location.search);
        var affiliate = ref.get('affiliate_id') || ref.get('a');
        if (affiliate) u.searchParams.set('affiliate_id', affiliate);
      } catch (e) { /* ignore */ }
      u.searchParams.set('wanted', 'true');
      if (overlay) u.searchParams.set('overlay', 'true');
      u.searchParams.set('referrer', window.location.href);
      return u.toString();
    } catch (e) {
      return '';
    }
  }

  // ---------------------------------------------------------------- wishlist
  var WISH_KEY = 'mirshop_wishlist_v1';
  var WISH_FILTER_KEY = 'mirshop_wishlist_filter';

  function readWishlist() {
    try {
      var raw = window.localStorage.getItem(WISH_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(function (s) { return typeof s === 'string' && s; }) : [];
    } catch (e) {
      return [];
    }
  }

  function saveWishlist(list) {
    try { window.localStorage.setItem(WISH_KEY, JSON.stringify(list)); } catch (e) { /* private mode */ }
  }

  function readFilter() {
    try { return window.localStorage.getItem(WISH_FILTER_KEY) === '1'; } catch (e) { return false; }
  }

  function saveFilter(on) {
    try { window.localStorage.setItem(WISH_FILTER_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
  }

  var wishlist = readWishlist();
  var filterOn = readFilter() && document.body.classList.contains('home');

  function isWished(slug) { return wishlist.indexOf(slug) !== -1; }

  function applyWishFilter() {
    var catalog = document.getElementById('catalog');
    if (catalog) catalog.classList.toggle('is-wish-only', filterOn);
    document.querySelectorAll('[data-wishlist-filter]').forEach(function (el) {
      el.classList.toggle('is-active', filterOn);
      el.setAttribute('aria-pressed', filterOn ? 'true' : 'false');
    });
    var empty = document.querySelector('[data-wishlist-empty]');
    if (empty) {
      var total = document.querySelectorAll('.catalog .product-card').length;
      var wished = document.querySelectorAll('.catalog .product-card.is-wished').length;
      empty.hidden = !(filterOn && total > 0 && wished === 0);
    }
  }

  function paintWishlist() {
    document.querySelectorAll('[data-wishlist-toggle]').forEach(function (btn) {
      var slug = btn.getAttribute('data-wishlist-toggle');
      if (!slug) {
        btn.classList.remove('is-wished');
        btn.setAttribute('aria-pressed', 'false');
        var blankHeart = btn.querySelector('.wish-btn__heart');
        if (blankHeart) blankHeart.textContent = '♡';
        return;
      }
      var on = isWished(slug);
      btn.classList.toggle('is-wished', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? TXT.remove : TXT.add);
      btn.setAttribute('title', on ? TXT.remove : TXT.add);
      var heart = btn.querySelector('.wish-btn__heart');
      if (heart) heart.textContent = on ? '♥' : '♡';
    });

    document.querySelectorAll('.product-card[data-product-slug]').forEach(function (card) {
      card.classList.toggle('is-wished', isWished(card.getAttribute('data-product-slug')));
    });

    document.querySelectorAll('[data-wishlist-count]').forEach(function (el) {
      el.textContent = String(wishlist.length);
    });

    applyWishFilter();
  }

  document.addEventListener('click', function (event) {
    var toggle = event.target.closest ? event.target.closest('[data-wishlist-toggle]') : null;
    if (toggle) {
      var slug = toggle.getAttribute('data-wishlist-toggle');
      if (slug) {
        event.preventDefault();
        var idx = wishlist.indexOf(slug);
        if (idx === -1) wishlist.push(slug); else wishlist.splice(idx, 1);
        saveWishlist(wishlist);
        paintWishlist();
      }
      return;
    }
    var filterBtn = event.target.closest ? event.target.closest('[data-wishlist-filter]') : null;
    if (filterBtn) {
      if (document.body.classList.contains('home')) {
        event.preventDefault();
        filterOn = !filterOn;
        saveFilter(filterOn);
        applyWishFilter();
        var catalog = document.getElementById('catalog');
        if (catalog && typeof catalog.scrollIntoView === 'function') {
          catalog.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } else {
        // From a detail page: switch the filter on and let the link open /#catalog.
        filterOn = true;
        saveFilter(true);
      }
    }
  });

  paintWishlist();

  // Auto-submit sort select (static mode: store-static.js sorts in place, so never reload)
  if (!STATIC_MODE) {
    document.querySelectorAll('select[data-autosubmit]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        if (sel.form) sel.form.submit();
      });
    });
  }

  // Product detail gallery
  var galleryMain = document.getElementById('gallery-main');
  var thumbs = document.querySelectorAll('.gallery__thumbs .thumb');
  thumbs.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var src = btn.getAttribute('data-src');
      if (!src || !galleryMain) return;
      galleryMain.src = src;
      thumbs.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
    });
  });

  // Quick view dialog
  var qv = document.getElementById('quickview');
  if (qv && typeof qv.showModal === 'function') {
    var lastFocus = null;

    function byId(id) { return document.getElementById(id); }

    function safeUrl(url) {
      if (typeof url !== 'string') return '#';
      if (/^https?:\/\//i.test(url) || (url.charAt(0) === '/' && url.charAt(1) !== '/')) return url;
      return '#';
    }

    function boldFragment(text) {
      var frag = document.createDocumentFragment();
      var parts = String(text).split(/(\*\*.+?\*\*)/g);
      parts.forEach(function (part) {
        if (!part) return;
        if (part.length > 4 && part.slice(0, 2) === '**' && part.slice(-2) === '**') {
          var strong = document.createElement('strong');
          strong.textContent = part.slice(2, -2);
          frag.appendChild(strong);
        } else {
          frag.appendChild(document.createTextNode(part.replace(/`/g, '')));
        }
      });
      return frag;
    }

    function renderDescription(text, container) {
      container.textContent = '';
      if (!text) return;
      var ul = null, ol = null, p = null;
      String(text).split(/\r?\n/).forEach(function (raw) {
        var line = raw.trim();
        if (!line) { p = null; ul = null; ol = null; return; }
        var h = line.match(/^(#{1,4})\s+(.+)$/);
        if (h) {
          p = null; ul = null; ol = null;
          var heading = document.createElement(h[1].length <= 2 ? 'h3' : 'h4');
          heading.appendChild(boldFragment(h[2]));
          container.appendChild(heading);
          return;
        }
        var bullet = line.match(/^[-*\u2022]\s+(.+)$/);
        if (bullet) {
          p = null; ol = null;
          if (!ul) { ul = document.createElement('ul'); container.appendChild(ul); }
          var li = document.createElement('li');
          li.appendChild(boldFragment(bullet[1]));
          ul.appendChild(li);
          return;
        }
        var num = line.match(/^\d+[.)]\s+(.+)$/);
        if (num) {
          p = null; ul = null;
          if (!ol) { ol = document.createElement('ol'); container.appendChild(ol); }
          var oli = document.createElement('li');
          oli.appendChild(boldFragment(num[1]));
          ol.appendChild(oli);
          return;
        }
        ul = null; ol = null;
        if (!p) {
          p = document.createElement('p');
          container.appendChild(p);
          p.appendChild(boldFragment(line));
        } else {
          p.appendChild(document.createTextNode(' '));
          p.appendChild(boldFragment(line));
        }
      });
    }

    function fillPrice(container, data) {
      container.textContent = '';
      var wrap = document.createElement('div');
      wrap.className = 'price' + (data.has_sale ? ' price--sale' : '');
      if (data.has_sale) {
        var now = document.createElement('span');
        now.className = 'price__now price__now--sale';
        now.textContent = data.sale_display;
        var was = document.createElement('span');
        was.className = 'price__was';
        was.textContent = data.price_display;
        var off = document.createElement('span');
        off.className = 'price__off';
        off.textContent = '\u2212' + data.discount_pct + '%';
        wrap.appendChild(now); wrap.appendChild(was); wrap.appendChild(off);
      } else {
        var plain = document.createElement('span');
        plain.className = 'price__now';
        plain.textContent = data.price_display;
        wrap.appendChild(plain);
      }
      container.appendChild(wrap);
    }

    function openQuickView(slug) {
      fetch(BASE + '/api/products/' + encodeURIComponent(slug) + (STATIC_MODE ? '.json' : ''), { headers: { 'Accept': 'application/json' } })
        .then(function (res) {
          if (!res.ok) throw new Error('not found');
          return res.json();
        })
        .then(function (payload) {
          var data = payload[lang] || payload.ko || payload.en;
          if (!data) return;

          var img = byId('qv-image');
          if (img) {
            img.src = safeUrl((payload.images && payload.images[0]) || '/static/images/placeholder.svg');
            img.alt = data.title || '';
          }
          var cat = byId('qv-cat');
          if (cat) {
            cat.textContent = ((payload.category_icon || '') + ' ' + (data.category_name || '')).trim();
            if (payload.category_accent) cat.style.setProperty('--accent', payload.category_accent);
            cat.style.display = data.category_name ? '' : 'none';
          }
          byId('qv-title').textContent = data.title || '';
          byId('qv-summary').textContent = data.summary || '';
          fillPrice(byId('qv-price'), data);
          byId('qv-note').textContent = data.price_note || '';
          var aff = byId('qv-affiliate');
          if (aff) {
            if (data.is_affiliate && data.affiliate_disclosure) {
              aff.textContent = data.affiliate_disclosure;
              aff.style.display = '';
            } else {
              aff.textContent = '';
              aff.style.display = 'none';
            }
          }

          var buy = byId('qv-buy');
          var isGumroad = payload.checkout_mode === 'gumroad';
          var buyLabel = isGumroad
            ? TXT.buyNow
            : (data.buy_label || payload.platform || (lang === 'ko' ? '\uAD6C\uB9E4\uD558\uAE30' : 'Buy now'));
          buy.textContent = buyLabel;
          var directUrl = isGumroad ? gumroadCheckoutUrl(payload.buy_url, false) : '';
          buy.href = safeUrl(directUrl || payload.buy_url);
          buy.rel = data.is_affiliate ? 'sponsored nofollow noopener' : 'noopener';
          buy.classList.toggle('buy-cta', isGumroad);
          buy.removeAttribute('data-affiliate-click');
          buy.removeAttribute('data-buy-click');
          buy.setAttribute('data-product-slug', payload.slug || slug);
          if (isGumroad) {
            buy.setAttribute('data-gumroad-buy', payload.buy_url || '');
            buy.setAttribute('data-buy-click', '');
          } else {
            buy.removeAttribute('data-gumroad-buy');
            if (payload.checkout_mode === 'affiliate') buy.setAttribute('data-affiliate-click', '');
          }
          var detail = byId('qv-detail');
          detail.href = STATIC_MODE
            ? safeUrl(BASE + STATIC_LANG_PREFIX + '/product/' + encodeURIComponent(payload.slug || slug) + '/')
            : safeUrl(payload.url);

          var qvWish = byId('qv-wish');
          if (qvWish) qvWish.setAttribute('data-wishlist-toggle', payload.slug || slug);
          paintWishlist();

          var list = byId('qv-includes');
          var includesWrap = byId('qv-includes-wrap');
          list.textContent = '';
          var items = data.includes_lines || [];
          items.forEach(function (item) {
            var li = document.createElement('li');
            li.textContent = item;
            list.appendChild(li);
          });
          if (includesWrap) includesWrap.style.display = items.length ? '' : 'none';

          renderDescription(data.description || '', byId('qv-desc'));

          lastFocus = document.activeElement;
          qv.showModal();
        })
        .catch(function () {
          window.location.href = BASE + STATIC_LANG_PREFIX + '/product/' + encodeURIComponent(slug) + (STATIC_MODE ? '/' : '');
        });
    }

    document.addEventListener('click', function (event) {
      var trigger = event.target.closest ? event.target.closest('[data-quickview]') : null;
      if (trigger) {
        event.preventDefault();
        openQuickView(trigger.getAttribute('data-quickview'));
        return;
      }
      if (event.target === qv) qv.close(); // backdrop click
      var closer = event.target.closest ? event.target.closest('[data-qv-close]') : null;
      if (closer) qv.close();
    });

    qv.addEventListener('close', function () {
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    });
  }

  // ---------------------------------------------------------------- in-page payment popup (Gumroad)
  var paymodal = document.getElementById('paymodal');
  if (paymodal) {
    var payBody = paymodal.querySelector('.paymodal__body');
    var payFallback = paymodal.querySelector('[data-paymodal-fallback]');
    var payTitle = paymodal.querySelector('#paymodal-title');
    var payNewTabs = Array.prototype.slice.call(paymodal.querySelectorAll('[data-paymodal-newtab]'));
    var PAY_TIMEOUT_MS = 12000;
    var payTimer = null;
    var payState = 'loading'; // loading | ready | failed
    var paySeq = 0;
    var payLastFocus = null;
    var payFrame = null;

    // ---- bilingual (KR/EN) popup chrome: starts in the site language, switches in place
    var paySheet = paymodal.querySelector('.paymodal__sheet');
    var payGuide = paymodal.querySelector('[data-paymodal-guide]');
    var payLangBtns = Array.prototype.slice.call(paymodal.querySelectorAll('[data-paymodal-lang]'));
    var payTextEls = Array.prototype.slice.call(paymodal.querySelectorAll('[data-i18n-ko]'));
    var payAriaEls = Array.prototype.slice.call(paymodal.querySelectorAll('[data-i18n-aria-ko]'));
    var payTitleEls = Array.prototype.slice.call(paymodal.querySelectorAll('[data-i18n-title-ko]'));
    var payLang = (paymodal.getAttribute('data-pay-lang') || lang) === 'en' ? 'en' : 'ko';

    var applyPayLang = function (next) {
      payLang = next === 'en' ? 'en' : 'ko';
      paymodal.setAttribute('data-pay-lang', payLang);
      if (paySheet) paySheet.setAttribute('lang', payLang);
      if (payGuide) payGuide.setAttribute('lang', payLang);
      payTextEls.forEach(function (el) {
        var value = el.getAttribute('data-i18n-' + payLang);
        if (value !== null) el.textContent = value;
      });
      payAriaEls.forEach(function (el) {
        var value = el.getAttribute('data-i18n-aria-' + payLang);
        if (value !== null) el.setAttribute('aria-label', value);
      });
      payTitleEls.forEach(function (el) {
        var value = el.getAttribute('data-i18n-title-' + payLang);
        if (value !== null) el.setAttribute('title', value);
      });
      payLangBtns.forEach(function (btn) {
        var on = btn.getAttribute('data-paymodal-lang') === payLang;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (payTitle) {
        var frameTitle = payTitle.getAttribute('data-frame-title-' + payLang);
        if (frameTitle !== null) payTitle.setAttribute('data-frame-title', frameTitle);
        if (payFrame) payFrame.setAttribute('title', payTitle.getAttribute('data-frame-title') || payTitle.textContent);
      }
    };
    applyPayLang(payLang);

    var payShowFallback = function () {
      if (paymodal.hidden) return;
      payState = 'failed';
      paymodal.classList.add('is-ready'); // hide the spinner, show the new-window fallback
      payFallback.hidden = false;
    };

    var payClose = function () {
      if (paymodal.hidden) return;
      paySeq += 1;
      if (payTimer) { clearTimeout(payTimer); payTimer = null; }
      payState = 'loading';
      paymodal.hidden = true;
      paymodal.classList.remove('is-ready');
      payFallback.hidden = true;
      document.documentElement.classList.remove('paymodal-open');
      if (payFrame && payFrame.parentNode) payFrame.parentNode.removeChild(payFrame);
      payFrame = null;
      if (payLastFocus && typeof payLastFocus.focus === 'function') {
        try { payLastFocus.focus(); } catch (e) { /* ignore */ }
      }
    };

    var payOpen = function (overlayUrl, fallbackHref) {
      if (!overlayUrl) return;
      paySeq += 1;
      var mySeq = paySeq;
      payState = 'loading';
      if (payTimer) { clearTimeout(payTimer); payTimer = null; }
      payFallback.hidden = true;
      paymodal.classList.remove('is-ready');
      Array.prototype.forEach.call(payNewTabs, function (a) { a.href = fallbackHref || overlayUrl; });
      // A fresh iframe for every open: its load event always belongs to this checkout.
      if (payFrame && payFrame.parentNode) payFrame.parentNode.removeChild(payFrame);
      payFrame = document.createElement('iframe');
      payFrame.className = 'paymodal__frame';
      payFrame.setAttribute('data-paymodal-frame', '');
      payFrame.setAttribute('allow', 'payment; clipboard-write');
      payFrame.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
      payFrame.setAttribute('title', payTitle ? (payTitle.getAttribute('data-frame-title') || payTitle.textContent) : 'Checkout');
      payFrame.addEventListener('load', function () {
        if (paymodal.hidden || mySeq !== paySeq) return;
        window.setTimeout(function () {
          if (paymodal.hidden || mySeq !== paySeq || payState !== 'loading') return;
          payState = 'ready';
          if (payTimer) { clearTimeout(payTimer); payTimer = null; }
          payFallback.hidden = true;
          paymodal.classList.add('is-ready');
        }, 120);
      });
      payFrame.addEventListener('error', function () {
        if (mySeq === paySeq) payShowFallback();
      });
      payLastFocus = document.activeElement;
      paymodal.hidden = false;
      document.documentElement.classList.add('paymodal-open');
      payBody.appendChild(payFrame);
      payFrame.src = overlayUrl;
      payTimer = window.setTimeout(function () {
        if (mySeq === paySeq && payState === 'loading') payShowFallback();
      }, PAY_TIMEOUT_MS);
      // Reachability probe: if Gumroad cannot be reached at all (offline, blocked, ad-blocker),
      // show the "continue in a new window" fallback instead of a blank frame.
      try {
        if (typeof window.fetch === 'function') {
          window.fetch(overlayUrl, { mode: 'no-cors', cache: 'no-store', credentials: 'omit' }).then(
            function () { /* reachable — the iframe load event decides readiness */ },
            function () {
              if (!paymodal.hidden && mySeq === paySeq) payShowFallback();
            }
          );
        }
      } catch (e) { /* ignore probe errors */ }
      var closeBtn = paymodal.querySelector('.paymodal__close');
      if (closeBtn && typeof closeBtn.focus === 'function') closeBtn.focus();
    };

    paymodal.addEventListener('click', function (event) {
      var target = event.target;
      var langBtn = target.closest ? target.closest('[data-paymodal-lang]') : null;
      if (langBtn) { applyPayLang(langBtn.getAttribute('data-paymodal-lang')); return; }
      if (target.closest && target.closest('[data-paymodal-close]')) { payClose(); return; }
      if (target.closest && target.closest('[data-paymodal-wait]')) {
        payFallback.hidden = true;
        if (payState !== 'ready') {
          payState = 'loading';
          paymodal.classList.remove('is-ready');
          if (payTimer) clearTimeout(payTimer);
          var waitSeq = paySeq;
          payTimer = window.setTimeout(function () {
            if (waitSeq === paySeq && payState === 'loading') payShowFallback();
          }, PAY_TIMEOUT_MS);
        }
      }
    });
    document.addEventListener('keydown', function (event) {
      if ((event.key === 'Escape' || event.key === 'Esc') && !paymodal.hidden) payClose();
    });

    document.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('a[data-gumroad-buy]') : null;
      if (!link) return;
      // Let Ctrl/Cmd/Shift-click and middle-click open the regular checkout in a new tab.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (typeof event.button === 'number' && event.button !== 0)) return;
      var overlayUrl = gumroadCheckoutUrl(link.getAttribute('data-gumroad-buy'), true);
      if (!overlayUrl) return; // keep the plain href navigation as the fallback
      event.preventDefault();
      var hostDialog = link.closest ? link.closest('dialog') : null;
      if (hostDialog && hostDialog.open) {
        try { hostDialog.close(); } catch (e) { /* ignore */ }
      }
      payOpen(overlayUrl, link.getAttribute('href') || link.getAttribute('data-gumroad-buy'));
    });
  }

  // ---------------------------------------------------------------- hero promotion slider
  var heroSlider = document.querySelector('[data-hero-slider]');
  if (heroSlider) {
    var track = heroSlider.querySelector('[data-slider-track]');
    var slides = Array.prototype.slice.call(heroSlider.querySelectorAll('[data-slide]'));
    var dots = Array.prototype.slice.call(heroSlider.querySelectorAll('[data-slider-dot]'));
    var prevBtn = heroSlider.querySelector('[data-slider-prev]');
    var nextBtn = heroSlider.querySelector('[data-slider-next]');
    var pauseBtn = heroSlider.querySelector('[data-slider-pause]');
    var pauseIcon = pauseBtn ? pauseBtn.querySelector('.hero-slider__pause-icon') : null;
    var countEl = heroSlider.querySelector('[data-slider-count]');
    var current = 0;
    var timer = null;
    var playing = true;
    var AUTOPLAY_MS = 5500;
    var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    var goTo = function (index, fromUser) {
      if (!slides.length) return;
      current = ((index % slides.length) + slides.length) % slides.length;
      if (track) track.style.transform = 'translateX(' + (-current * 100) + '%)';
      slides.forEach(function (slide, i) {
        var active = i === current;
        slide.classList.toggle('is-active', active);
        slide.setAttribute('aria-hidden', active ? 'false' : 'true');
        if (active) slide.removeAttribute('inert'); else slide.setAttribute('inert', '');
      });
      dots.forEach(function (dot, i) {
        var active = i === current;
        dot.classList.toggle('is-active', active);
        if (active) dot.setAttribute('aria-current', 'true'); else dot.removeAttribute('aria-current');
      });
      if (countEl) countEl.textContent = (current + 1) + ' / ' + slides.length;
      if (fromUser) restart();
    };
    var stop = function () { if (timer) { clearInterval(timer); timer = null; } };
    var start = function () {
      if (reduceMotion || !playing || slides.length < 2) return;
      stop();
      timer = setInterval(function () { goTo(current + 1, false); }, AUTOPLAY_MS);
    };
    var restart = function () { stop(); start(); };
    var setPlaying = function (on) {
      playing = on;
      if (pauseBtn) {
        pauseBtn.setAttribute('aria-pressed', on ? 'false' : 'true');
        pauseBtn.setAttribute('aria-label', on ? pauseBtn.getAttribute('data-label-pause') : pauseBtn.getAttribute('data-label-play'));
        pauseBtn.classList.toggle('is-paused', !on);
      }
      if (pauseIcon) pauseIcon.textContent = on ? '\u275A\u275A' : '\u25B6';
      if (on) start(); else stop();
    };

    if (prevBtn) prevBtn.addEventListener('click', function () { goTo(current - 1, true); });
    if (nextBtn) nextBtn.addEventListener('click', function () { goTo(current + 1, true); });
    dots.forEach(function (dot) {
      dot.addEventListener('click', function () { goTo(parseInt(dot.getAttribute('data-slider-dot'), 10) || 0, true); });
    });
    if (pauseBtn) pauseBtn.addEventListener('click', function () { setPlaying(!playing); });

    heroSlider.addEventListener('mouseenter', stop);
    heroSlider.addEventListener('mouseleave', function () { if (playing) start(); });
    heroSlider.addEventListener('focusin', stop);
    heroSlider.addEventListener('focusout', function () {
      if (playing && !heroSlider.contains(document.activeElement)) start();
    });
    heroSlider.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(current - 1, true); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(current + 1, true); }
    });

    var touchX = null;
    heroSlider.addEventListener('touchstart', function (e) {
      touchX = e.touches && e.touches[0] ? e.touches[0].clientX : null;
      stop();
    }, { passive: true });
    heroSlider.addEventListener('touchend', function (e) {
      if (touchX === null) return;
      var dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : touchX) - touchX;
      touchX = null;
      if (Math.abs(dx) > 42) goTo(current + (dx < 0 ? 1 : -1), true);
      else if (playing) start();
    }, { passive: true });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else if (playing) start();
    });

    goTo(0, false);
    start();
  }

  // ---------------------------------------------------------------- header live search
  // (static build: store-static.js owns search/category/sort filtering)
  var headSearch = document.querySelector('[data-head-search]');
  var headInput = document.querySelector('[data-head-search-input]');
  if (headSearch && headInput && !STATIC_MODE) {
    var clearButtons = Array.prototype.slice.call(document.querySelectorAll('[data-head-search-clear]'));
    var headClear = headSearch.querySelector('[data-head-search-clear]');
    var isHome = document.body.classList.contains('home');
    var catalog = document.getElementById('catalog');
    var isFiltered = !!(catalog && catalog.getAttribute('data-filtered') === '1');
    var liveMode = isHome && !!catalog && !isFiltered;
    var cards = liveMode ? Array.prototype.slice.call(catalog.querySelectorAll('.product-card')) : [];
    var resultsCount = document.querySelector('[data-results-count]');
    var searchEmpty = document.querySelector('[data-search-empty]');
    var picksSection = document.getElementById('picks');
    var baseCountText = resultsCount ? resultsCount.textContent.replace(/\s+/g, ' ').trim() : '';
    var countTmpl = resultsCount ? (resultsCount.getAttribute('data-search-tmpl') || '{q} \u00b7 {n}') : '';
    var debounceId = null;

    var syncClear = function () {
      var hasValue = headInput.value.length > 0;
      if (headClear) headClear.hidden = !hasValue;
    };

    var runLiveSearch = function () {
      if (!liveMode) return;
      var raw = headInput.value.trim();
      var tokens = raw.toLowerCase().split(/\s+/).filter(Boolean);
      var matches = 0;
      cards.forEach(function (card) {
        var hay = (card.getAttribute('data-search') || '').toLowerCase();
        var show = tokens.every(function (tok) { return hay.indexOf(tok) !== -1; });
        card.hidden = !show;
        if (show) matches += 1;
      });
      if (resultsCount) {
        if (tokens.length) {
          resultsCount.textContent = countTmpl.replace('{q}', raw).replace('{n}', String(matches));
        } else {
          resultsCount.textContent = baseCountText;
        }
      }
      if (searchEmpty) {
        var emptyNow = tokens.length > 0 && matches === 0;
        searchEmpty.hidden = !emptyNow;
        var qEl = searchEmpty.querySelector('[data-search-empty-q]');
        if (qEl) qEl.textContent = emptyNow ? '\u201c' + raw + '\u201d' : '';
      }
      if (picksSection) picksSection.classList.toggle('is-search-hidden', tokens.length > 0);
    };

    var scheduleSearch = function () {
      syncClear();
      if (!liveMode) return;
      if (debounceId) clearTimeout(debounceId);
      debounceId = setTimeout(function () { debounceId = null; runLiveSearch(); }, 90);
    };

    headInput.addEventListener('input', scheduleSearch);

    clearButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        headInput.value = '';
        syncClear();
        if (liveMode) {
          runLiveSearch();
          headInput.focus();
          return;
        }
        if (isHome && isFiltered) {
          var url = new URL(window.location.href);
          if (url.searchParams.has('q')) {
            url.searchParams.delete('q');
            window.location.href = url.pathname + (url.search ? url.search : '') + '#catalog';
            return;
          }
        }
        headInput.focus();
      });
    });

    syncClear();
    if (liveMode && headInput.value.trim()) runLiveSearch();
  }
})();
