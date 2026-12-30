/* takjihun trans (구 잘로 번역기) — UI wiring. Settings live on the device only (localStorage). */
(function () {
  'use strict';
  var C = window.TranslatorCore;
  var WEB_VERSION = '2.6.0';   // bump on every web-only change (shown in ⚙ settings)
  var LS = { token: 'zt.tjToken', target: 'zt.koTarget', mode: 'zt.mode', oldKey: 'zt.apiKey', oldModel: 'zt.model' };
  var $ = function (id) { return document.getElementById(id); };

  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { if (v == null || v === '') localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }

  var storedTarget = lsGet(LS.target, 'vi'), storedMode = lsGet(LS.mode, 'auto');
  var state = { koTarget: C.isForeign(storedTarget) ? storedTarget : 'vi', mode: (storedMode === 'ko' || C.isForeign(storedMode)) ? storedMode : 'auto', busy: false, lastResult: '', copyText: '' };
  var LANG_SHORT = { vi: '베트남어', en: '영어', ja: '일본어' };

  var el = {
    input: $('input'), mode: $('mode'), detect: $('detect'), translate: $('translateBtn'), result: $('result'),
    resultLabel: $('resultLabel'), mainLabel: $('mainLabel'), subBlock: $('subBlock'), subLabel: $('subLabel'), resultSub: $('resultSub'), error: $('error'), copy: $('copyBtn'), paste: $('pasteBtn'), clear: $('clearBtn'),
    speakMain: $('speakMain'), speakSub: $('speakSub'), voiceBox: $('voiceBox'), voiceRows: $('voiceRows'),
    swap: $('swapBtn'), settingsBtn: $('settingsBtn'), dialog: $('settings'), token: $('apiKey'), showKey: $('showKey'),
    save: $('saveKeyBtn'), del: $('deleteKeyBtn'), test: $('testKeyBtn'), close: $('closeSettingsBtn'),
    settingsMsg: $('settingsMsg'), firstRunHint: $('firstRunHint'), notice: $('setupNotice'), toast: $('toast'), segs: document.querySelectorAll('.seg-btn'), seg: document.querySelector('.seg')
  };

  // Android APK wrapper exposes a native bridge (clipboard, camera screens, settings storage, updates).
  var AB = (typeof window.AndroidBridge === 'object' && window.AndroidBridge) || null;
  function abCall(name) {
    if (!AB || typeof AB[name] !== 'function') return undefined;
    try { return AB[name].apply(AB, Array.prototype.slice.call(arguments, 1)); } catch (e) { return undefined; }
  }

  // v2.2: translation goes through the 번역플 server (ChatGPT / Gemini), not the paid xAI API. The old xAI key is erased here
  // and in the app's native storage, so the native photo screen stops using Grok as well (it falls back to on-device ML Kit).
  lsSet(LS.oldKey, ''); lsSet(LS.oldModel, '');
  function clearNativeKey() { if (AB && typeof AB.syncSettings === 'function') { try { AB.syncSettings('', ''); } catch (e) {} } }
  clearNativeKey();

  function savedToken() { return C.cleanToken(lsGet(LS.token, '')); }
  // v2.2.1: the native photo screen (app 2.2+) translates through the 번역플 server too -> hand it the 접속 코드.
  // Only apps that have setServerToken get it (an older app would have no use for it).
  function syncToken() { if (AB && typeof AB.setServerToken === 'function') { try { AB.setServerToken(savedToken()); } catch (e) {} } }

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
    var src = C.LANGS[d.source] || '외국어';
    el.detect.textContent = (d.auto ? '자동: ' : '') + src + ' → ' + C.LANGS[d.target];
  }

  // ---- v2.4: 🔊 read aloud ----
  // In the Android app (2.4+) the phone's text-to-speech engine speaks through AndroidBridge.speak(text, lang, id) and reports the
  // end with window.onNativeSpeakEnd(id) (a WebView has no speechSynthesis). In a normal browser the Web Speech API is used.
  var TTS_LOCALE = { ko: 'ko-KR', vi: 'vi-VN', en: 'en-US', ja: 'ja-JP' };
  var speech = { main: null, sub: null, playing: null, seq: 0 };   // main / sub = { text, lang }; playing = { which, id }
  function speakBtn(which) { return which === 'main' ? el.speakMain : el.speakSub; }
  function renderSpeak() {
    ['main', 'sub'].forEach(function (w) {
      var b = speakBtn(w), on = !!(speech.playing && speech.playing.which === w);
      b.hidden = !speech[w];
      b.classList.toggle('on', on);
      b.textContent = on ? '⏹' : '🔊';
      b.setAttribute('aria-label', on ? '읽기 멈춤' : '발음 듣기');
    });
  }
  function setSpeech(main, sub) {
    stopSpeak();
    var ok = function (x) { return x && x.text && x.text.trim() && TTS_LOCALE[x.lang] ? { text: x.text.trim(), lang: x.lang } : null; };
    speech.main = ok(main); speech.sub = ok(sub);
    renderSpeak();
  }
  function stopSpeak() {
    if (!speech.playing) return;
    speech.playing = null;
    if (AB && typeof AB.stopSpeak === 'function') { try { AB.stopSpeak(); } catch (e) {} }
    else if (!AB && window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    renderSpeak();
  }
  function speakEnded(id) { if (speech.playing && speech.playing.id === id) { speech.playing = null; renderSpeak(); } }
  window.onNativeSpeakEnd = speakEnded;
  function toggleSpeak(which) {
    var item = speech[which];
    if (!item) return;
    if (speech.playing && speech.playing.which === which) { stopSpeak(); return; }
    stopSpeak();
    var id = which + (++speech.seq);
    if (AB) {
      if (typeof AB.speak !== 'function') { toast('앱을 업데이트하면 발음을 들을 수 있어요 (⚙ → 업데이트 확인)'); return; }
      speech.playing = { which: which, id: id }; renderSpeak();
      try { AB.speak(item.text, item.lang, id); } catch (e) { speakEnded(id); }
      return;
    }
    if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') { toast('이 브라우저는 소리로 읽기를 지원하지 않아요.'); return; }
    var u = new window.SpeechSynthesisUtterance(item.text);
    u.lang = TTS_LOCALE[item.lang];
    u.onend = u.onerror = function () { speakEnded(id); };
    speech.playing = { which: which, id: id }; renderSpeak();
    try { window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); } catch (e) { speakEnded(id); }
  }

  // ---- v2.6: choose the 🔊 voice (app 2.7+) ----
  // AndroidBridge.requestVoices(lang) answers with window.onNativeVoices({ lang, voices: [key…], current, tone });
  // AndroidBridge.setVoice(lang, key, tone) saves the choice on the phone ('' = automatic / normal tone).
  var VOICE_LANGS = ['vi', 'en', 'ja', 'ko'];
  var VOICE_SAMPLE = { vi: 'Xin chào, rất vui được gặp bạn. Hôm nay bạn thế nào?', en: 'Hello, nice to meet you. How are you today?',
    ja: 'こんにちは、はじめまして。今日はお元気ですか？', ko: '안녕하세요, 만나서 반갑습니다. 오늘 어떠세요?' };
  var TONES = [['', '톤 보통'], ['0.9', '조금 낮게'], ['0.8', '낮게'], ['0.7', '아주 낮게']];
  var voiceUi = {};   // lang -> { voice: <select>, tone: <select> }
  function canPickVoice() { return !!(AB && typeof AB.requestVoices === 'function' && typeof AB.setVoice === 'function' && typeof AB.speak === 'function'); }
  function opt(value, label) { var o = document.createElement('option'); o.value = value; o.textContent = label; return o; }
  function previewVoice(lang) {
    stopSpeak();
    try { AB.speak(VOICE_SAMPLE[lang], lang, 'pv' + (++speech.seq)); } catch (e) {}
  }
  function buildVoiceRows() {
    if (el.voiceRows.firstChild) return;
    VOICE_LANGS.forEach(function (lang) {
      var row = document.createElement('div'); row.className = 'voice-row'; row.setAttribute('data-lang', lang);
      var name = document.createElement('span'); name.className = 'voice-lang'; name.textContent = C.LANGS[lang];
      var voice = document.createElement('select'); voice.className = 'voice-sel'; voice.setAttribute('aria-label', C.LANGS[lang] + ' 음성');
      voice.appendChild(opt('', '자동'));
      var tone = document.createElement('select'); tone.className = 'tone-sel'; tone.setAttribute('aria-label', C.LANGS[lang] + ' 톤');
      TONES.forEach(function (t) { tone.appendChild(opt(t[0], t[1])); });
      var play = document.createElement('button'); play.type = 'button'; play.className = 'ghost voice-play'; play.textContent = '▶';
      play.setAttribute('aria-label', C.LANGS[lang] + ' 들어보기');
      var changed = function () { try { AB.setVoice(lang, voice.value, tone.value); } catch (e) {} previewVoice(lang); };
      voice.addEventListener('change', changed); tone.addEventListener('change', changed);
      play.addEventListener('click', function () { previewVoice(lang); });
      row.appendChild(name); row.appendChild(voice); row.appendChild(tone); row.appendChild(play);
      el.voiceRows.appendChild(row);
      voiceUi[lang] = { voice: voice, tone: tone };
    });
  }
  function loadVoices() {
    if (!canPickVoice()) { el.voiceBox.hidden = true; return; }
    buildVoiceRows(); el.voiceBox.hidden = false;
    VOICE_LANGS.forEach(function (lang) { try { AB.requestVoices(lang); } catch (e) {} });
  }
  window.onNativeVoices = function (info) {
    var ui = info && voiceUi[info.lang];
    if (!ui) return;
    var list = Array.isArray(info.voices) ? info.voices : [];
    while (ui.voice.options.length > 1) ui.voice.remove(1);
    list.forEach(function (key, i) { ui.voice.appendChild(opt(String(key), '음성 ' + (i + 1))); });
    ui.voice.value = list.indexOf(info.current) >= 0 ? info.current : '';
    var tone = String(info.tone || '');
    ui.tone.value = TONES.some(function (t) { return t[0] === tone; }) ? tone : '';
  };

  function renderNotice() { el.notice.hidden = !!savedToken(); }

  function showError(msg) { el.error.textContent = msg; el.error.hidden = !msg; }

  /** Clear / plain text result (single block). */
  function setResult(text, label) {
    state.lastResult = text || ''; state.copyText = text || '';
    el.result.classList.remove('loading');
    el.result.textContent = text || '';
    el.mainLabel.hidden = true; el.subBlock.hidden = true; el.resultSub.textContent = '';
    setSpeech(null, null);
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
    setSpeech({ text: p.foreign, lang: p.foreignLang }, { text: p.korean, lang: 'ko' });
    el.copy.disabled = !p.copyText;
    el.copy.classList.remove('done'); el.copy.textContent = p.korean ? '복사 (두 언어)' : '복사';
    el.resultLabel.textContent = '번역 결과 (' + C.LANGS[r.direction.target] + ')';
  }

  function doTranslate() {
    if (state.busy) return;
    var text = el.input.value;
    showError('');
    if (!text.trim()) { showError('번역할 텍스트를 입력해 주세요.'); return; }
    if (!savedToken()) { showError('번역플 접속 코드가 없습니다. 오른쪽 위 ⚙ 설정에서 접속 코드를 입력해 주세요.'); openSettings(); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { showError('오프라인 상태입니다. 인터넷 연결을 확인해 주세요.'); return; }
    state.busy = true;
    el.translate.disabled = true; el.translate.textContent = '번역 중…';
    el.mainLabel.hidden = true; el.subBlock.hidden = true; setSpeech(null, null);
    el.result.classList.add('loading'); el.result.textContent = '번역 중… (번역플 서버)'; el.copy.disabled = true;
    C.translate(text, { token: savedToken(), mode: state.mode, koTarget: state.koTarget })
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
    el.token.value = savedToken();
    el.token.placeholder = 'abcdef-ghijkm-npqrst-uvwxyz';
    if (el.firstRunHint) el.firstRunHint.hidden = !!savedToken();
    renderVersion(); loadVoices();
    el.token.type = 'password'; el.showKey.checked = false; el.settingsMsg.textContent = ''; el.settingsMsg.className = 'hint';
    if (typeof el.dialog.showModal === 'function') { if (!el.dialog.open) el.dialog.showModal(); } else el.dialog.setAttribute('open', '');
  }
  function closeSettings() {
    if (AB && typeof AB.stopSpeak === 'function') { try { AB.stopSpeak(); } catch (e) {} }   // a voice preview may still be playing
    if (typeof el.dialog.close === 'function') el.dialog.close(); else el.dialog.removeAttribute('open');
  }
  function settingsMsg(msg, cls) { el.settingsMsg.textContent = msg; el.settingsMsg.className = 'hint ' + (cls || ''); }
  function badTokenMessage(t) { return '접속 코드 형식이 맞지 않아요 (예: abcdef-ghijkm-npqrst-uvwxyz, 지금 ' + t.length + '자). 다시 확인해 주세요.'; }

  function saveSettings() {
    var t = C.cleanToken(el.token.value);
    el.token.value = t;
    if (!t) {
      lsSet(LS.token, '');
      renderNotice();
      settingsMsg('접속 코드가 비어 있습니다. 번역플 접속 코드를 입력해 주세요.', 'bad');
      return false;
    }
    if (!C.tokenLooksValid(t)) { renderNotice(); settingsMsg(badTokenMessage(t), 'bad'); return false; }
    lsSet(LS.token, t);
    syncToken();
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
  el.speakMain.addEventListener('click', function () { toggleSpeak('main'); });
  el.speakSub.addEventListener('click', function () { toggleSpeak('sub'); });
  el.settingsBtn.addEventListener('click', openSettings);
  el.close.addEventListener('click', closeSettings);
  el.showKey.addEventListener('change', function () { el.token.type = el.showKey.checked ? 'text' : 'password'; });
  el.save.addEventListener('click', function () { if (saveSettings()) setTimeout(closeSettings, 500); });
  el.del.addEventListener('click', function () { lsSet(LS.token, ''); syncToken(); el.token.value = ''; renderNotice(); settingsMsg('접속 코드가 삭제되었습니다. 번역하려면 다시 입력해 주세요.', 'ok'); });
  el.test.addEventListener('click', function () {
    var t = C.cleanToken(el.token.value);
    el.token.value = t;
    if (!t) { settingsMsg('접속 코드를 먼저 입력하세요.', 'bad'); return; }
    if (!C.tokenLooksValid(t)) { settingsMsg(badTokenMessage(t), 'bad'); return; }
    settingsMsg('테스트 중… (번역플 서버, 몇 초 걸려요)');
    C.translate('Xin chào', { token: t, mode: 'ko' })
      .then(function (r) { settingsMsg('연결 성공 ✓ (Xin chào → ' + r.text + ')  저장을 눌러 주세요.', 'ok'); },
            function (err) { settingsMsg(err.message, 'bad'); });
  });

  // v2.0: native photo / live camera translation (only inside the Android app). No key is passed here: app 2.2+ photo
  // translation uses the 번역플 server with the 접속 코드 from syncToken(), older apps / live camera translate on the device.
  var camTools = document.getElementById('cameraTools');
  if (AB && AB.openPhoto && camTools) {
    camTools.hidden = false;
    document.getElementById('photoCamBtn').addEventListener('click', function () { AB.openPhoto('', '', 'camera'); });
    document.getElementById('photoGalBtn').addEventListener('click', function () { AB.openPhoto('', '', 'gallery'); });
    document.getElementById('liveBtn').addEventListener('click', function () { AB.openLive('', ''); });
  }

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
  renderTarget(); renderNotice(); syncToken();
  // first run (no code yet): open ⚙ settings right away with a Korean prompt
  if (!savedToken()) setTimeout(function () {
    openSettings();
    settingsMsg('처음 한 번만: 번역플 접속 코드를 입력하고 저장을 눌러 주세요. 코드는 이 휴대폰에만 저장돼요.', '');
  }, 300);

  // Android share target: ?text=... (shared from Zalo etc.)
  try {
    var q = new URLSearchParams(location.search);
    var shared = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n').trim();
    if (shared) {
      el.input.value = shared; renderDetect();
      history.replaceState(null, '', location.pathname);
      if (savedToken()) doTranslate();
    }
  } catch (e) {}

  if (!AB && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
