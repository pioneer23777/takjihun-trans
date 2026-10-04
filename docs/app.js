/* takjihun trans (구 잘로 번역기) — UI wiring. Settings live on the device only (localStorage + Android app storage). */
(function () {
  'use strict';
  var C = window.TranslatorCore;
  var WEB_VERSION = '2.1.1';   // bump on every web-only change (shown in ⚙ settings)
  var LS = { key: 'zt.apiKey', model: 'zt.model', target: 'zt.koTarget', mode: 'zt.mode' };
  var $ = function (id) { return document.getElementById(id); };

  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { if (v == null || v === '') localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }

  var storedTarget = lsGet(LS.target, 'vi'), storedMode = lsGet(LS.mode, 'auto');
  var state = { koTarget: C.isForeign(storedTarget) ? storedTarget : 'vi', mode: (storedMode === 'ko' || C.isForeign(storedMode)) ? storedMode : 'auto', busy: false, lastResult: '', copyText: '' };
  var LANG_SHORT = { vi: '베트남어', en: '영어', ja: '일본어' };

  var el = {
    input: $('input'), mode: $('mode'), detect: $('detect'), translate: $('translateBtn'), result: $('result'),
    resultLabel: $('resultLabel'), mainLabel: $('mainLabel'), subBlock: $('subBlock'), subLabel: $('subLabel'), resultSub: $('resultSub'), error: $('error'), copy: $('copyBtn'), paste: $('pasteBtn'), clear: $('clearBtn'),
    swap: $('swapBtn'), settingsBtn: $('settingsBtn'), dialog: $('settings'), apiKey: $('apiKey'), showKey: $('showKey'),
    model: $('model'), save: $('saveKeyBtn'), del: $('deleteKeyBtn'), test: $('testKeyBtn'), close: $('closeSettingsBtn'),
    settingsMsg: $('settingsMsg'), firstRunHint: $('firstRunHint'), notice: $('setupNotice'), toast: $('toast'), segs: document.querySelectorAll('.seg-btn'), seg: document.querySelector('.seg')
  };

  // Android APK wrapper exposes a native bridge (clipboard, camera screens, key storage, updates).
  var AB = (typeof window.AndroidBridge === 'object' && window.AndroidBridge) || null;
  function abCall(name) {
    if (!AB || typeof AB[name] !== 'function') return undefined;
    try { return AB[name].apply(AB, Array.prototype.slice.call(arguments, 1)); } catch (e) { return undefined; }
  }

  // v2.1: no built-in key any more. The user enters their own xAI key once in ⚙ settings; it is kept in localStorage
  // and (inside the Android app) also in the app's private storage, so it survives web UI updates / origin changes.
  (function migrateKey() {
    if (lsGet(LS.key, '')) return;
    var k = String(abCall('getApiKey') || '').trim();
    if (k) {
      lsSet(LS.key, k);
      var m = String(abCall('getModel') || '').trim();
      if (m && !lsGet(LS.model, '')) lsSet(LS.model, m);
    }
  })();
  // xAI keys are xai- plus a long alphanumeric token. Pastes often include chat text,
  // quotes, line breaks, or zero-width characters; keep only the token.
  var KEY_RE = /^xai-[A-Za-z0-9]{20,}$/;
  function extractApiKey(raw) {
    var s = String(raw || '').replace(/[\u200b\u200c\u200d\ufeff]/g, '');
    var at = s.indexOf('xai-');
    if (at < 0) return s.trim();
    // Drop spaces/newlines that sit inside the token, then keep the first xai- run.
    // Stop before a following word so surrounding chat text is not glued on.
    var out = 'xai-';
    var i = at + 4;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (/[A-Za-z0-9]/.test(ch)) { out += ch; i++; continue; }
      if (!/[ \t\r\n\f\v\u00a0]/.test(ch)) break;
      var j = i;
      while (j < s.length && /[ \t\r\n\f\v\u00a0]/.test(s.charAt(j))) j++;
      if (j >= s.length || !/[A-Za-z0-9]/.test(s.charAt(j))) break;
      var k = j;
      while (k < s.length && /[A-Za-z0-9]/.test(s.charAt(k))) k++;
      var run = s.slice(j, k);
      var inside = /[0-9]/.test(run) || run.length >= 12 ||
        (/[A-Z]/.test(run) && /[a-z]/.test(run) && run.length >= 6 && !/^[A-Z][a-z]+$/.test(run));
      if (!inside) break;
      i = j;
    }
    var m = out.match(/xai-[A-Za-z0-9]+/);
    return m ? m[0] : s.trim();
  }
  function incompleteKeyMessage(k) {
    return 'API 키가 잘린 것 같습니다 (길이 ' + k.length + '). 키 전체를 다시 붙여넣어 주세요.';
  }
  function savedKey() { return extractApiKey(lsGet(LS.key, '')); }
  function apiKey() { return savedKey(); }
  function model() { return lsGet(LS.model, '') || C.DEFAULT_MODEL; }

  var toastTimer;
  function toast(msg) {
    el.toast.textContent = msg; el.toast.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.toast.hidden = true; }, 1800);
  }

  function renderTarget() {
    el.segs.forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.target === state.koTarget)); });
    el.mode.value = state.mode;
    el.seg.classList.toggle('dim', state.mode !== 'auto');
    renderDetect();
  }

  function renderDetect() {
    var t = el.input.value.trim();
    if (!t) { el.detect.innerHTML = '&nbsp;'; return; }
    var d = C.resolveDirection(t, state.mode, state.koTarget);
    var src = d.source === 'ko' ? '한국어' : '외국어';
    el.detect.textContent = (d.auto ? '자동: ' : '') + src + ' → ' + C.LANGS[d.target];
  }

  function renderNotice() { el.notice.hidden = !!apiKey(); }

  function showError(msg) { el.error.textContent = msg; el.error.hidden = !msg; }

  /** Clear / plain text result (single block). */
  function setResult(text, label) {
    state.lastResult = text || ''; state.copyText = text || '';
    el.result.classList.remove('loading');
    el.result.textContent = text || '';
    el.mainLabel.hidden = true; el.subBlock.hidden = true; el.resultSub.textContent = '';
    el.copy.disabled = !text;
    el.copy.classList.remove('done'); el.copy.textContent = '복사';
    if (label) el.resultLabel.textContent = label;
  }

  /** Foreign-language text on top, Korean below (see TranslatorCore.makePair). */
  function showPair(r) {
    var p = r.pair, lang = LANG_SHORT[p.foreignLang] || '';
    state.lastResult = r.text; state.copyText = p.copyText;
    el.result.classList.remove('loading');
    el.result.textContent = p.foreign;
    el.mainLabel.textContent = p.foreignRole === 'translation' ? lang + ' 번역' : '원문' + (lang ? ' (' + lang + ')' : '');
    el.mainLabel.hidden = false;
    el.resultSub.textContent = p.korean;
    el.subLabel.textContent = p.koreanRole === 'back' ? '한국어 역번역 (뜻 확인용)' : '한국어 번역';
    el.subBlock.classList.toggle('back', p.koreanRole === 'back');
    el.subBlock.hidden = !p.korean;
    el.copy.disabled = !p.copyText;
    el.copy.classList.remove('done'); el.copy.textContent = p.korean ? '복사 (두 언어)' : '복사';
    el.resultLabel.textContent = '번역 결과 (' + C.LANGS[r.direction.target] + ')';
  }

  function doTranslate() {
    if (state.busy) return;
    var text = el.input.value;
    showError('');
    if (!text.trim()) { showError('번역할 텍스트를 입력해 주세요.'); return; }
    if (!apiKey()) { showError('API 키가 없습니다. 오른쪽 위 ⚙ 설정에서 xAI API 키를 입력해 주세요.'); openSettings(); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { showError('오프라인 상태입니다. 인터넷 연결을 확인해 주세요.'); return; }
    state.busy = true;
    el.translate.disabled = true; el.translate.textContent = '번역 중…';
    el.mainLabel.hidden = true; el.subBlock.hidden = true;
    el.result.classList.add('loading'); el.result.textContent = '번역 중…'; el.copy.disabled = true;
    C.translate(text, { apiKey: apiKey(), model: model(), mode: state.mode, koTarget: state.koTarget })
      .then(function (r) {
        showPair(r);
      }, function (err) {
        setResult('');
        showError(err.message);
        if (err.kind === 'nokey' || err.status === 401) openSettings();
      })
      .then(function () {
        state.busy = false; el.translate.disabled = false; el.translate.textContent = '번역';
      });
  }

  function copyText(text) {
    if (AB && AB.copyText) {
      try { if (AB.copyText(text)) return Promise.resolve(); } catch (e) {}
    }
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }
  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.fontSize = '16px';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error('copy failed'));
    });
  }

  function openSettings() {
    el.apiKey.value = savedKey(); el.model.value = lsGet(LS.model, '');
    el.apiKey.placeholder = 'xai-...';
    if (el.firstRunHint) el.firstRunHint.hidden = !!savedKey();
    renderVersion();
    el.apiKey.type = 'password'; el.showKey.checked = false; el.settingsMsg.textContent = ''; el.settingsMsg.className = 'hint';
    if (typeof el.dialog.showModal === 'function') { if (!el.dialog.open) el.dialog.showModal(); } else el.dialog.setAttribute('open', '');
  }
  function closeSettings() { if (typeof el.dialog.close === 'function') el.dialog.close(); else el.dialog.removeAttribute('open'); }
  function settingsMsg(msg, cls) { el.settingsMsg.textContent = msg; el.settingsMsg.className = 'hint ' + (cls || ''); }

  function saveSettings() {
    var k = extractApiKey(el.apiKey.value);
    el.apiKey.value = k;
    lsSet(LS.model, el.model.value.trim());
    if (!k) {
      lsSet(LS.key, '');
      renderNotice();
      settingsMsg('키가 비어 있습니다. xAI API 키(xai-…)를 입력해 주세요.', 'bad');
      return false;
    }
    if (!KEY_RE.test(k)) {
      renderNotice();
      settingsMsg(incompleteKeyMessage(k), 'bad');
      return false;
    }
    lsSet(LS.key, k);
    renderNotice();
    if (el.firstRunHint) el.firstRunHint.hidden = true;
    settingsMsg('저장되었습니다.', 'ok');
    return true;
  }

  // ---- events ----
  el.translate.addEventListener('click', doTranslate);
  el.input.addEventListener('input', renderDetect);
  el.input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doTranslate(); } });
  el.mode.addEventListener('change', function () { state.mode = el.mode.value; lsSet(LS.mode, state.mode); renderTarget(); });
  el.segs.forEach(function (b) {
    b.addEventListener('click', function () {
      if (!C.isForeign(b.dataset.target)) return;
      state.koTarget = b.dataset.target; lsSet(LS.target, state.koTarget);
      if (state.mode !== 'auto') { state.mode = 'auto'; lsSet(LS.mode, 'auto'); }
      renderTarget();
    });
  });
  el.copy.addEventListener('click', function () {
    if (!state.copyText) return;
    copyText(state.copyText).then(function () {
      el.copy.classList.add('done'); el.copy.textContent = '복사됨 ✓'; toast('복사되었습니다. 잘로에 붙여넣으세요.');
    }, function () { toast('복사 실패 — 결과를 길게 눌러 복사하세요.'); });
  });
  el.paste.addEventListener('click', function () {
    if (AB && AB.readClipboard) {
      var t = ''; try { t = AB.readClipboard() || ''; } catch (e) {}
      if (t) { el.input.value = t; renderDetect(); } else { el.input.focus(); toast('클립보드가 비어 있습니다. 입력창을 길게 눌러 붙여넣기 하세요.'); }
      return;
    }
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (t) {
        if (t) { el.input.value = t; renderDetect(); }
      }, function () { el.input.focus(); toast('입력창을 길게 눌러 붙여넣기 하세요.'); });
    } else { el.input.focus(); toast('입력창을 길게 눌러 붙여넣기 하세요.'); }
  });
  el.clear.addEventListener('click', function () { el.input.value = ''; setResult('', '번역 결과'); showError(''); renderDetect(); el.input.focus(); });
  el.swap.addEventListener('click', function () {
    if (!state.lastResult) return;
    el.input.value = state.lastResult; setResult('', '번역 결과'); renderDetect();
  });
  el.settingsBtn.addEventListener('click', openSettings);
  el.close.addEventListener('click', closeSettings);
  el.showKey.addEventListener('change', function () { el.apiKey.type = el.showKey.checked ? 'text' : 'password'; });
  el.save.addEventListener('click', function () { if (saveSettings()) setTimeout(closeSettings, 500); });
  el.del.addEventListener('click', function () { lsSet(LS.key, ''); el.apiKey.value = ''; renderNotice(); settingsMsg('키가 삭제되었습니다. 번역하려면 키를 다시 입력해 주세요.', 'ok'); });
  el.test.addEventListener('click', function () {
    var k = extractApiKey(el.apiKey.value);
    el.apiKey.value = k;
    if (!k) { settingsMsg('키를 먼저 입력하세요.', 'bad'); return; }
    if (!KEY_RE.test(k)) { settingsMsg(incompleteKeyMessage(k), 'bad'); return; }
    settingsMsg('테스트 중…');
    C.translate('Xin chào', { apiKey: k, model: el.model.value.trim() || C.DEFAULT_MODEL, mode: 'ko' })
      .then(function (r) { settingsMsg('연결 성공 ✓ (Xin chào → ' + r.text + ')  저장을 눌러 주세요.', 'ok'); },
            function (err) { settingsMsg(err.message, 'bad'); });
  });

  // v2.0: native photo / live camera translation (only inside the Android app)
  var camTools = document.getElementById('cameraTools');
  if (AB && AB.openPhoto && camTools) {
    camTools.hidden = false;
    document.getElementById('photoCamBtn').addEventListener('click', function () { AB.openPhoto(savedKey(), lsGet(LS.model, ''), 'camera'); });
    document.getElementById('photoGalBtn').addEventListener('click', function () { AB.openPhoto(savedKey(), lsGet(LS.model, ''), 'gallery'); });
    document.getElementById('liveBtn').addEventListener('click', function () { AB.openLive(savedKey(), lsGet(LS.model, '')); });
  }
  function syncNative() { if (AB && AB.syncSettings) { try { AB.syncSettings(savedKey(), lsGet(LS.model, '')); } catch (e) {} } }
  el.save.addEventListener('click', syncNative);
  el.del.addEventListener('click', syncNative);
  syncNative();

  // v2.1: app / web version + "업데이트 확인" (native APK update, Android app only)
  function renderVersion() {
    var box = document.getElementById('updateBox');
    if (!box) return;
    var app = abCall('appVersion');
    box.hidden = !(AB && typeof AB.checkUpdate === 'function');
    document.getElementById('versionInfo').textContent = (app ? '앱 v' + app + ' · ' : '') + '화면 v' + WEB_VERSION;
  }
  var upBtn = document.getElementById('checkUpdateBtn');
  if (upBtn) upBtn.addEventListener('click', function () {
    closeSettings();
    if (AB && typeof AB.checkUpdate === 'function') abCall('checkUpdate'); else toast('앱에서만 사용할 수 있어요.');
  });
  var noticeKeyBtn = document.getElementById('noticeKeyBtn');
  if (noticeKeyBtn) noticeKeyBtn.addEventListener('click', openSettings);

  // ---- init ----
  renderTarget(); renderNotice();
  // first run (no key yet): open ⚙ settings right away with a Korean prompt
  if (!apiKey()) setTimeout(function () {
    openSettings();
    settingsMsg('처음 한 번만: xAI API 키를 입력하고 저장을 눌러 주세요. 키는 이 휴대폰에만 저장돼요.', '');
  }, 300);

  // Android share target: ?text=... (shared from Zalo etc.)
  try {
    var q = new URLSearchParams(location.search);
    var shared = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n').trim();
    if (shared) {
      el.input.value = shared; renderDetect();
      history.replaceState(null, '', location.pathname);
      if (apiKey()) doTranslate();
    }
  } catch (e) {}

  if (!AB && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
