/* 미르샵 리포트 — GitHub Pages 무슬립 정적 페이지 (서버 없음).
 *
 * - 리포트 내용(카탈로그 수·외부 링크·안내 문구·UI 문구)은 reports.enc.json 에만 있고,
 *   올바른 비밀번호를 입력했을 때 이 브라우저의 메모리 안에서만 복호화된다.
 *   (Web Crypto: PBKDF2-HMAC-SHA256 200,000회 + AES-256-GCM 256bit)
 * - 사용자가 입력한 실적 기록은 잠금 해제 시 파생한 같은 키로 암호화해 localStorage 에 보관한다.
 *   → 잠그면 메모리의 키·데이터를 즉시 버리고, 저장소에는 암호문만 남는다.
 * - 이 파일에는 페이로드 데이터(수치·링크·안내 문구)가 한 글자도 들어 있지 않다. */
(function () {
  'use strict';

  var ENC_URL = 'reports.enc.json';
  var STORE_KEY = 'mirshop.reports.v1.records';
  var MAX_COUNT = 1000000000;
  var MAX_MONEY = 1000000000000;

  var state = { key: null, payload: null, records: [], period: 'month', notice: '' };

  function $(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function b64ToBytes(b64) {
    var bin = atob(String(b64 || ''));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToB64(buf) {
    var bytes = new Uint8Array(buf);
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }

  async function deriveKey(pin, env) {
    if (!window.crypto || !window.crypto.subtle) throw new Error('unsupported');
    var material = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64ToBytes(env.salt), iterations: Number(env.iter) || 200000, hash: 'SHA-256' },
      material, { name: 'AES-GCM', length: 256 }, false, ['decrypt', 'encrypt']
    );
  }

  async function decryptJson(key, ivB64, ctB64) {
    var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(ivB64) }, key, b64ToBytes(ctB64));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  async function encryptJson(key, obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return JSON.stringify({ v: 1, iv: bytesToB64(iv), ct: bytesToB64(ct) });
  }

  function kstToday() {
    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  }

  function addDays(iso, delta) {
    var d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  }

  function num(n) {
    return (Number(n) || 0).toLocaleString('ko-KR');
  }

  function won(n) {
    var ui = state.payload ? state.payload.ui : {};
    return num(n) + (ui.wonSuffix || '');
  }

  function newId() {
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function channelList() {
    return (state.payload && state.payload.channels) || [];
  }

  function channelMeta(key) {
    var list = channelList();
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return list[list.length - 1];
  }

  /* ------------------------------------------------------------------ unlock / lock */
  async function unlock(pin) {
    var res;
    try { res = await fetch(ENC_URL, { cache: 'no-store' }); }
    catch (e) { throw { kind: 'net' }; }
    if (!res.ok) throw { kind: 'net' };
    var env;
    try { env = await res.json(); } catch (e) { throw { kind: 'net' }; }
    if (!env || env.alg !== 'AES-256-GCM' || !env.salt || !env.iv || !env.ct) throw { kind: 'net' };

    var key;
    try { key = await deriveKey(pin, env); } catch (e) { throw { kind: 'crypto' }; }

    var payload;
    try { payload = await decryptJson(key, env.iv, env.ct); }
    catch (e) { throw { kind: 'pin' }; }
    if (!payload || payload.app !== 'mirshop-reports' || !payload.ui) throw { kind: 'pin' };

    state.key = key;
    state.payload = payload;
    state.period = 'month';
    state.notice = '';
    await loadRecords();

    $('reportApp').hidden = false;
    $('lockScreen').hidden = true;
    document.body.classList.remove('rpt-locked');
    $('reportsPin').value = '';
    renderApp();
    window.scrollTo(0, 0);
  }

  async function onUnlockSubmit(ev) {
    ev.preventDefault();
    var input = $('reportsPin'), btn = $('reportsUnlock'), err = $('lockError');
    var pin = input.value || '';
    err.hidden = true; err.textContent = '';
    if (!pin) {
      err.textContent = '비밀번호를 입력해 주세요.';
      err.hidden = false;
      input.focus();
      return;
    }
    btn.disabled = true;
    try {
      await unlock(pin);
    } catch (e) {
      var kind = e && e.kind;
      if (kind === 'net') err.textContent = '암호화된 리포트 파일을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.';
      else if (kind === 'crypto') err.textContent = '이 브라우저에서는 암호화 해제를 지원하지 않아요.';
      else err.textContent = '비밀번호가 올바르지 않습니다.';
      err.hidden = false;
      try { input.select(); } catch (e2) { /* 무시 */ }
    } finally {
      btn.disabled = false;
    }
  }

  function lock() {
    state.key = null;
    state.payload = null;
    state.records = [];
    state.period = 'month';
    state.notice = '';
    var app = $('reportApp');
    app.hidden = true;
    app.innerHTML = '';
    var input = $('reportsPin'), err = $('lockError');
    input.value = '';
    err.hidden = true; err.textContent = '';
    $('lockScreen').hidden = false;
    document.body.classList.add('rpt-locked');
    window.scrollTo(0, 0);
    try { input.focus(); } catch (e) { /* 무시 */ }
  }

  /* ------------------------------------------------------------------ records (encrypted localStorage) */
  function normalizeRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var date = String(raw.recorded_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    var keys = channelList().map(function (c) { return c.key; });
    var channel = raw.channel;
    if (keys.indexOf(channel) < 0) channel = keys.length ? keys[keys.length - 1] : 'other';
    function iv(v, max) {
      v = Number(v);
      if (!isFinite(v) || v < 0) return 0;
      v = Math.floor(v);
      return Math.min(v, max);
    }
    return {
      id: String(raw.id || newId()).slice(0, 64),
      recorded_date: date,
      channel: channel,
      clicks: iv(raw.clicks, MAX_COUNT),
      orders: iv(raw.orders, MAX_COUNT),
      revenue_krw: iv(raw.revenue_krw, MAX_MONEY),
      commission_krw: iv(raw.commission_krw, MAX_MONEY),
      note: String(raw.note == null ? '' : raw.note).slice(0, 300),
      created_at: String(raw.created_at || new Date().toISOString()),
      seq: iv(raw.seq, 1000000000000000)
    };
  }

  async function loadRecords() {
    state.records = [];
    state.notice = '';
    var raw = null;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
    if (!raw) return;
    try {
      var env = JSON.parse(raw);
      var data = await decryptJson(state.key, env.iv, env.ct);
      var list = Array.isArray(data) ? data : (data && Array.isArray(data.records) ? data.records : []);
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var r = normalizeRecord(list[i]);
        if (r) out.push(r);
      }
      state.records = out;
    } catch (e) {
      state.notice = (state.payload && state.payload.ui && state.payload.ui.recordsUnreadable) || '';
    }
  }

  async function saveRecords() {
    if (!state.key) return;
    try {
      var env = await encryptJson(state.key, { app: 'mirshop-reports-records', v: 1, records: state.records });
      localStorage.setItem(STORE_KEY, env);
    } catch (e) { /* 저장소 차단·용량 초과 시에도 화면은 유지 */ }
  }

  /* ------------------------------------------------------------------ summary */
  function periodRange(key) {
    var today = kstToday();
    if (key === 'all') return [null, null];
    if (key === '30d') return [addDays(today, -29), today];
    return [today.slice(0, 8) + '01', today];
  }

  function periodRows() {
    var range = periodRange(state.period), start = range[0], end = range[1];
    return state.records.filter(function (r) {
      if (start && r.recorded_date < start) return false;
      if (end && r.recorded_date > end) return false;
      return true;
    }).sort(function (a, b) {
      if (a.recorded_date !== b.recorded_date) return a.recorded_date < b.recorded_date ? 1 : -1;
      return (b.seq || 0) - (a.seq || 0);
    });
  }

  function summarize(rows) {
    var channels = channelList().map(function (c) {
      return { key: c.key, label: c.label, icon: c.icon, color: c.color, clicks: 0, orders: 0, revenue_krw: 0, commission_krw: 0, count: 0 };
    });
    var byKey = {};
    channels.forEach(function (c) { byKey[c.key] = c; });
    var totals = { clicks: 0, orders: 0, revenue_krw: 0, commission_krw: 0, count: 0 };
    rows.forEach(function (r) {
      var bucket = byKey[r.channel] || channels[channels.length - 1];
      ['clicks', 'orders', 'revenue_krw', 'commission_krw'].forEach(function (f) {
        var v = Number(r[f]) || 0;
        bucket[f] += v;
        totals[f] += v;
      });
      bucket.count += 1;
      totals.count += 1;
    });
    var basis = totals.commission_krw > 0 ? 'commission' : (totals.revenue_krw > 0 ? 'revenue' : '');
    var field = basis ? basis + '_krw' : '';
    var base = field ? totals[field] : 0;
    channels.forEach(function (c) {
      var share = base > 0 ? Math.round(c[field] * 1000 / base) / 10 : 0;
      c.share = share;
      c.bar_width = share > 0 ? Math.min(100, Math.max(2, share)) : 0;
    });
    return { totals: totals, channels: channels, basis: basis };
  }

  /* ------------------------------------------------------------------ render */
  function statCard(label, value, sub, kpi) {
    var wonCls = (kpi === 'revenue' || kpi === 'commission') ? ' stat-card__value--won' : '';
    return '<div class="stat-card"' + (kpi ? ' data-kpi="' + esc(kpi) + '"' : '') + '>' +
      '<span class="stat-card__label">' + esc(label) + '</span>' +
      '<strong class="stat-card__value' + wonCls + '">' + esc(value) + '</strong>' +
      '<span class="stat-card__sub">' + esc(sub) + '</span></div>';
  }

  function linkCard(link) {
    var ui = state.payload.ui;
    return '<a class="report-card" href="' + esc(link.url) + '" target="_blank" rel="noopener noreferrer" data-report-key="' + esc(link.key) + '">' +
      '<span class="report-card__icon" aria-hidden="true">' + esc(link.icon) + '</span>' +
      '<span class="report-card__body">' +
        '<strong class="report-card__title">' + esc(link.title) + '</strong>' +
        '<span class="report-card__desc">' + esc(link.desc) + '</span>' +
        '<span class="report-card__foot"><span class="report-card__host">' + esc(link.host) + '</span><span class="report-card__go">' + esc(ui.linksGo) + '</span></span>' +
      '</span></a>';
  }

  function renderApp() {
    var p = state.payload, ui = p.ui, cat = p.catalog;
    var today = kstToday();
    var channelOptions = channelList().map(function (c) {
      return '<option value="' + esc(c.key) + '">' + esc(c.icon + ' ' + c.label) + '</option>';
    }).join('');

    $('reportApp').innerHTML = '' +
      '<div class="rpt-wrap">' +
        '<header class="rpt-head">' +
          '<div><h1>' + esc(ui.title) + '</h1><p class="rpt-sub">' + esc(ui.subtitle) + '</p></div>' +
          '<div class="rpt-actions"><button type="button" class="btn btn--sm" id="btnLock">' + esc(ui.lock) + '</button></div>' +
        '</header>' +

        '<section class="rpt-section" aria-labelledby="catTitle">' +
          '<h2 class="rpt-section__title" id="catTitle">' + esc(ui.catalogTitle) + ' <span class="muted">' + esc(ui.catalogSub) + '</span></h2>' +
          '<div class="stat-grid" id="catalogGrid">' +
            statCard(ui.catVisible, num(cat.visible), ui.catVisibleSub.replace('{total}', num(cat.total))) +
            statCard(ui.catOwn, num(cat.own_digital), ui.catOwnSub) +
            statCard(ui.catAffiliate, num(cat.affiliate), ui.catAffiliateSub) +
            statCard(ui.catCategories, num(cat.categories), ui.catCategoriesSub) +
          '</div>' +
        '</section>' +

        '<section class="rpt-section" aria-labelledby="salesTitle">' +
          '<div class="rpt-section__head">' +
            '<h2 class="rpt-section__title" id="salesTitle">' + esc(ui.salesTitle) + ' <span class="muted" id="periodLabel"></span></h2>' +
            '<nav class="period-tabs" id="periodTabs" aria-label="' + esc(ui.salesTitle) + '"></nav>' +
          '</div>' +
          '<div id="salesNotice"></div>' +
          '<div class="stat-grid stat-grid--sales" id="salesKpis"></div>' +
          '<div id="salesEmpty"></div>' +
          '<div class="sales-grid">' +
            '<div class="panel">' +
              '<div class="panel__head"><h2>' + esc(ui.tableTitle) + '</h2><span class="pill pill--plat" id="tablePeriodPill"></span></div>' +
              '<p class="panel__help">' + esc(ui.tableHelp) + '</p>' +
              '<div class="table-wrap" id="salesTable"></div>' +
            '</div>' +
            '<div class="panel">' +
              '<div class="panel__head"><h2>' + esc(ui.chartTitle) + '</h2></div>' +
              '<p class="panel__help" id="chartHelp"></p>' +
              '<div class="share-chart" id="shareChart" role="img" aria-label="' + esc(ui.chartTitle) + '"></div>' +
            '</div>' +
          '</div>' +
          '<p class="sales-note">' + esc(p.honest_note) + '</p>' +
        '</section>' +

        '<section class="rpt-section" aria-labelledby="addTitle">' +
          '<h2 class="rpt-section__title" id="addTitle">' + esc(ui.addTitle) + '</h2>' +
          '<div class="form-card"><form id="saleForm" class="sales-form" novalidate>' +
            '<div class="form-grid sales-form__grid">' +
              '<div class="field"><label for="saleDate">' + esc(ui.fieldDate) + '</label><input id="saleDate" name="recorded_date" type="date" value="' + esc(today) + '" max="' + esc(today) + '" required></div>' +
              '<div class="field"><label for="saleChannel">' + esc(ui.fieldChannel) + '</label><select id="saleChannel" name="channel">' + channelOptions + '</select></div>' +
              '<div class="field"><label for="saleClicks">' + esc(ui.fieldClicks) + '</label><input id="saleClicks" name="clicks" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></div>' +
              '<div class="field"><label for="saleOrders">' + esc(ui.fieldOrders) + '</label><input id="saleOrders" name="orders" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></div>' +
              '<div class="field"><label for="saleRevenue">' + esc(ui.fieldRevenue) + '</label><input id="saleRevenue" name="revenue_krw" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></div>' +
              '<div class="field"><label for="saleCommission">' + esc(ui.fieldCommission) + '</label><input id="saleCommission" name="commission_krw" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></div>' +
              '<div class="field field--wide"><label for="saleNote">' + esc(ui.fieldNote) + '</label><input id="saleNote" name="note" type="text" maxlength="300" placeholder="' + esc(ui.notePlaceholder) + '"></div>' +
            '</div>' +
            '<p class="hint">' + esc(ui.addHint) + '</p>' +
            '<div id="formError" class="alert alert--error" role="alert" hidden></div>' +
            '<div class="form-actions"><button type="submit" class="btn btn--primary" id="saleSubmit">' + esc(ui.addButton) + '</button></div>' +
          '</form></div>' +
        '</section>' +

        '<section class="rpt-section" aria-labelledby="listTitle">' +
          '<h2 class="rpt-section__title" id="listTitle">' + esc(ui.listTitle) + ' <span class="muted" id="listMeta"></span></h2>' +
          '<div class="rpt-tools">' +
            '<button type="button" class="btn btn--sm" id="btnExport">' + esc(ui.exportButton) + '</button>' +
            '<button type="button" class="btn btn--sm" id="btnImport">' + esc(ui.importButton) + '</button>' +
            '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
          '</div>' +
          '<div id="listNotice"></div>' +
          '<div id="salesList"></div>' +
        '</section>' +

        '<section class="rpt-section" aria-labelledby="linksTitle">' +
          '<h2 class="rpt-section__title" id="linksTitle">' + esc(ui.linksTitle) + ' <span class="muted">' + esc(ui.linksSub) + '</span></h2>' +
          '<div class="report-grid">' + (p.links || []).map(linkCard).join('') + '</div>' +
        '</section>' +

        '<p class="rpt-note" id="storageNote">' + esc(ui.storageNote) + '</p>' +
        '<p class="rpt-backup"><a href="' + esc(p.backup_url) + '" target="_blank" rel="noopener nofollow" id="backupLink">' + esc(ui.backupLink) + '</a></p>' +
        '<p class="rpt-note" id="backupNote">' + esc(ui.backupNote) + '</p>' +
        '<footer class="rpt-foot">' + esc(ui.footBefore) + ' <code>' + esc(p.ga4_id) + '</code>' + esc(ui.footAfter) + '</footer>' +
      '</div>';

    bindApp();
    renderSales();
  }

  function bindApp() {
    $('btnLock').addEventListener('click', lock);
    $('periodTabs').addEventListener('click', function (ev) {
      var target = ev.target && ev.target.closest ? ev.target.closest('[data-period]') : null;
      if (!target) return;
      var key = target.getAttribute('data-period');
      if (!key || key === state.period) return;
      state.period = key;
      renderSales();
    });
    $('saleForm').addEventListener('submit', onAddSubmit);
    $('salesList').addEventListener('click', onListClick);
    $('btnExport').addEventListener('click', exportJson);
    $('btnImport').addEventListener('click', function () { $('importFile').click(); });
    $('importFile').addEventListener('change', onImportChange);
  }

  function periodDisplayLabel() {
    var p = state.payload, today = kstToday();
    for (var i = 0; i < p.periods.length; i++) {
      if (p.periods[i].key === state.period) {
        var label = p.periods[i].label;
        if (p.periods[i].key === 'month' && p.ui.monthSuffix) {
          label += p.ui.monthSuffix.replace('{y}', today.slice(0, 4)).replace('{m}', String(parseInt(today.slice(5, 7), 10)));
        }
        return label;
      }
    }
    return '';
  }

  function renderSales() {
    var p = state.payload, ui = p.ui;
    var rows = periodRows();
    var sum = summarize(rows);
    var label = periodDisplayLabel();

    $('salesNotice').innerHTML = state.notice ? '<p class="rpt-note">' + esc(state.notice) + '</p>' : '';
    $('periodLabel').textContent = '· ' + label;
    $('tablePeriodPill').textContent = label;

    $('periodTabs').innerHTML = p.periods.map(function (it) {
      var active = it.key === state.period;
      return '<button type="button" class="period-tab' + (active ? ' is-active' : '') + '" data-period="' + esc(it.key) + '"' + (active ? ' aria-current="true"' : '') + '>' + esc(it.label) + '</button>';
    }).join('');

    var countText = ui.recordsCountFmt.replace('{n}', num(sum.totals.count));
    $('salesKpis').innerHTML = '' +
      statCard(ui.kpiClicks, num(sum.totals.clicks), label + ' · ' + countText, 'clicks') +
      statCard(ui.kpiOrders, num(sum.totals.orders), label + ' ' + ui.basisSuffix, 'orders') +
      statCard(ui.kpiRevenue, won(sum.totals.revenue_krw), label + ' ' + ui.basisSuffix, 'revenue') +
      statCard(ui.kpiCommission, won(sum.totals.commission_krw), ui.kpiCommissionSub, 'commission');

    $('salesEmpty').innerHTML = sum.totals.count ? '' :
      '<div class="empty-state" data-empty-sales="1">' +
        '<span class="empty-state__icon" aria-hidden="true">📭</span>' +
        '<div><strong>' + esc(ui.emptyTitle) + '</strong><p>' + esc(ui.emptyBody.replace('{label}', label)) + '</p></div>' +
      '</div>';

    $('salesTable').innerHTML = salesTableHtml(sum);

    $('chartHelp').textContent = sum.basis === 'commission' ? ui.chartHelpCommission :
      (sum.basis === 'revenue' ? ui.chartHelpRevenue : ui.chartHelpEmpty);
    $('shareChart').innerHTML = sum.channels.map(function (c) {
      return '<div class="share-row" data-channel="' + esc(c.key) + '">' +
        '<span class="share-row__label">' + esc(c.icon + ' ' + c.label) + '</span>' +
        '<span class="share-row__track"><span class="share-row__fill" style="width: ' + c.bar_width + '%; background: ' + esc(c.color) + '"></span></span>' +
        '<span class="share-row__value">' + c.share + '%</span></div>';
    }).join('');

    $('listMeta').textContent = '· ' + num(sum.totals.count) + (ui.countUnit || '') + ' · ' + label;
    $('salesList').innerHTML = rows.length ? salesListHtml(rows) : '<p class="empty-admin">' + esc(ui.listEmpty) + '</p>';
  }

  function salesTableHtml(sum) {
    var ui = state.payload.ui;
    var body = sum.channels.map(function (c) {
      return '<tr data-channel="' + esc(c.key) + '">' +
        '<td class="nowrap"><span class="ch-dot" style="background: ' + esc(c.color) + '"></span>' + esc(c.icon + ' ' + c.label) + '</td>' +
        '<td class="t-right">' + num(c.clicks) + '</td>' +
        '<td class="t-right">' + num(c.orders) + '</td>' +
        '<td class="t-right nowrap">' + won(c.revenue_krw) + '</td>' +
        '<td class="t-right nowrap">' + won(c.commission_krw) + '</td></tr>';
    }).join('');
    return '<table class="data-table data-table--sales" data-sales-table><thead><tr>' +
      '<th scope="col">' + esc(ui.colChannel) + '</th>' +
      '<th scope="col" class="t-right">' + esc(ui.colClicks) + '</th>' +
      '<th scope="col" class="t-right">' + esc(ui.colOrders) + '</th>' +
      '<th scope="col" class="t-right">' + esc(ui.colRevenue) + '</th>' +
      '<th scope="col" class="t-right">' + esc(ui.colCommission) + '</th>' +
      '</tr></thead><tbody>' + body +
      '<tr class="sales-total-row" data-channel="total">' +
        '<td><strong>' + esc(ui.colTotal) + '</strong></td>' +
        '<td class="t-right"><strong>' + num(sum.totals.clicks) + '</strong></td>' +
        '<td class="t-right"><strong>' + num(sum.totals.orders) + '</strong></td>' +
        '<td class="t-right nowrap"><strong>' + won(sum.totals.revenue_krw) + '</strong></td>' +
        '<td class="t-right nowrap"><strong>' + won(sum.totals.commission_krw) + '</strong></td>' +
      '</tr></tbody></table>';
  }

  function salesListHtml(rows) {
    var ui = state.payload.ui;
    return '<div class="table-wrap"><table class="data-table data-table--sales-list" data-sales-list><thead><tr>' +
      '<th scope="col">' + esc(ui.colDate) + '</th>' +
      '<th scope="col">' + esc(ui.colChannel) + '</th>' +
      '<th scope="col" class="t-right">' + esc(ui.colClicks) + '</th>' +
      '<th scope="col" class="t-right">' + esc(ui.colOrders) + '</th>' +
      '<th scope="col" class="t-right">' + esc(ui.colRevenue) + '</th>' +
      '<th scope="col" class="t-right">' + esc(ui.colCommission) + '</th>' +
      '<th scope="col">' + esc(ui.colNote) + '</th>' +
      '<th scope="col" aria-label="' + esc(ui.colDelete) + '"></th></tr></thead><tbody>' +
      rows.map(function (r) {
        var ch = channelMeta(r.channel) || { icon: '', label: '', color: '#94a3b8' };
        return '<tr data-sale-id="' + esc(r.id) + '">' +
          '<td class="nowrap">' + esc(r.recorded_date) + '</td>' +
          '<td class="nowrap"><span class="ch-dot" style="background: ' + esc(ch.color) + '"></span>' + esc(ch.icon + ' ' + ch.label) + '</td>' +
          '<td class="t-right">' + num(r.clicks) + '</td>' +
          '<td class="t-right">' + num(r.orders) + '</td>' +
          '<td class="t-right nowrap">' + won(r.revenue_krw) + '</td>' +
          '<td class="t-right nowrap">' + won(r.commission_krw) + '</td>' +
          '<td class="sale-note">' + esc(r.note ? r.note : '—') + '</td>' +
          '<td class="t-right nowrap"><button type="button" class="btn btn--danger btn--xs" data-delete="' + esc(r.id) + '">' + esc(ui.deleteButton) + '</button></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>';
  }

  /* ------------------------------------------------------------------ actions */
  function parseCount(raw, label, max, errors, ui) {
    var text = String(raw == null ? '' : raw).trim().replace(/[,\s]/g, '');
    if (text === '') return 0;
    if (!/^\d+$/.test(text)) { errors.push(label + ui.errNumberSuffix); return 0; }
    var value = parseInt(text, 10);
    if (value > max) { errors.push(label + ui.errTooBig.replace('{max}', num(max))); return 0; }
    return value;
  }

  async function onAddSubmit(ev) {
    ev.preventDefault();
    var ui = state.payload.ui;
    var errBox = $('formError');
    errBox.hidden = true; errBox.textContent = '';
    var errors = [];
    var today = kstToday();
    var date = String($('saleDate').value || '').trim() || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push(ui.errDate);
    else if (date > today) errors.push(ui.errDateFuture);
    else if (date < '2000-01-01') errors.push(ui.errDateOld);

    var channel = $('saleChannel').value;
    var keys = channelList().map(function (c) { return c.key; });
    if (keys.indexOf(channel) < 0) errors.push(ui.errChannel);

    var clicks = parseCount($('saleClicks').value, ui.fieldClicks, MAX_COUNT, errors, ui);
    var orders = parseCount($('saleOrders').value, ui.fieldOrders, MAX_COUNT, errors, ui);
    var revenue = parseCount($('saleRevenue').value, ui.fieldRevenue, MAX_MONEY, errors, ui);
    var commission = parseCount($('saleCommission').value, ui.fieldCommission, MAX_MONEY, errors, ui);
    var note = String($('saleNote').value || '').trim().slice(0, 300);
    if (!clicks && !orders && !revenue && !commission) errors.push(ui.errNeedOne);

    if (errors.length) {
      errBox.innerHTML = errors.map(function (m) { return '<div>· ' + esc(m) + '</div>'; }).join('');
      errBox.hidden = false;
      return;
    }

    state.records.push({
      id: newId(), recorded_date: date, channel: channel,
      clicks: clicks, orders: orders, revenue_krw: revenue, commission_krw: commission,
      note: note, created_at: new Date().toISOString(), seq: Date.now()
    });
    await saveRecords();
    $('saleDate').value = today;
    $('saleClicks').value = ''; $('saleOrders').value = '';
    $('saleRevenue').value = ''; $('saleCommission').value = ''; $('saleNote').value = '';
    if (keys.length) $('saleChannel').value = keys[0];
    renderSales();
  }

  async function onListClick(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-delete]') : null;
    if (!btn) return;
    var id = btn.getAttribute('data-delete');
    if (!state.payload) return;
    if (!window.confirm(state.payload.ui.confirmDelete)) return;
    state.records = state.records.filter(function (r) { return r.id !== id; });
    await saveRecords();
    renderSales();
  }

  function exportJson() {
    var data = { app: 'mirshop-reports', version: 1, exported_at: new Date().toISOString(), records: state.records };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'mirshop-reports-' + kstToday() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 800);
  }

  async function onImportChange(ev) {
    var input = ev.target;
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    await importJsonFile(file);
  }

  async function importJsonFile(file) {
    var ui = state.payload.ui;
    var notice = $('listNotice');
    notice.innerHTML = '';
    try {
      var text = await file.text();
      var data = JSON.parse(text);
      var list = Array.isArray(data) ? data : (data && Array.isArray(data.records) ? data.records : null);
      if (!list) throw new Error('invalid');
      var existing = {};
      state.records.forEach(function (r) { existing[r.id] = true; });
      var added = 0, skipped = 0;
      list.forEach(function (raw) {
        var r = normalizeRecord(raw);
        if (!r) return;
        if (existing[r.id]) { skipped += 1; return; }
        existing[r.id] = true;
        state.records.push(r);
        added += 1;
      });
      if (added) {
        await saveRecords();
        renderSales();
      }
      if (!added && !skipped) {
        notice.innerHTML = '<p class="rpt-note">' + esc(ui.importEmpty) + '</p>';
        return;
      }
      notice.innerHTML = '<p class="rpt-note" data-import-result="ok">' + esc(ui.importDone.replace('{n}', num(added)).replace('{skipped}', num(skipped))) + '</p>';
    } catch (e) {
      notice.innerHTML = '<div class="alert alert--error" role="alert">' + esc(ui.importInvalid) + '</div>';
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    var form = $('lockForm');
    if (form) form.addEventListener('submit', onUnlockSubmit);
  });
})();
