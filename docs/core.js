/*
 * takjihun trans — pure logic (no DOM). Works in the browser (window.TranslatorCore)
 * and in Node (module.exports) so it can be unit-tested.
 *
 * v2.2 (2026-12-18): translation goes through the 번역플 server (its ChatGPT / Gemini tabs — the same engine and rules
 * that translate the Zalo messages), no paid API. POST https://pioneer237.com/api/tj/translate with the 번역플 접속 코드
 * (entered once in ⚙ settings) in the X-TJ-Token header. The code is never stored here; it is passed in at call time.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TranslatorCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SERVER = 'https://pioneer237.com';
  var ENDPOINT = SERVER + '/api/tj/translate';
  var LANGS = { ko: '한국어', vi: '베트남어', en: '영어', ja: '일본어' };
  /** Foreign languages the user can translate Korean into (and whose input is translated to Korean). */
  var FOREIGN = ['vi', 'en', 'ja'];
  function isForeign(l) { return FOREIGN.indexOf(l) >= 0; }

  /** Share of Hangul among letter characters (0..1). */
  function hangulRatio(text) {
    var s = String(text || '');
    var hangul = (s.match(/[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/g) || []).length;
    var letters = (s.match(/\p{L}/gu) || []).length;
    return letters ? hangul / letters : 0;
  }

  function isKorean(text) {
    return hangulRatio(text) >= 0.3;
  }

  /**
   * Decide source/target.
   * mode: 'auto' | 'ko' | 'vi' | 'en' | 'ja'   (non-auto = force that target language)
   * koTarget: 'vi' | 'en' | 'ja'  (target used when auto mode sees Korean input; default 'vi')
   * v2.5 — cross: true = foreign text into ANOTHER foreign language (e.g. English typed while 베트남어 is selected ->
   * Vietnamese, with Korean underneath). In auto mode that happens when the typed language differs from koTarget; text in
   * the koTarget language itself still goes to Korean.
   */
  function resolveDirection(text, mode, koTarget) {
    koTarget = isForeign(koTarget) ? koTarget : 'vi';
    var korean = isKorean(text);
    if (mode === 'ko') return { source: korean ? 'ko' : 'auto', target: 'ko', auto: false };
    if (isForeign(mode)) {
      if (korean) return { source: 'ko', target: mode, auto: false };
      var g = guessForeignLang(text);
      return { source: isForeign(g) ? g : 'auto', target: mode, auto: false, cross: true };
    }
    if (korean) return { source: 'ko', target: koTarget, auto: true };
    var fl = guessForeignLang(text);
    if (isForeign(fl) && fl !== koTarget) return { source: fl, target: koTarget, auto: true, cross: true };
    return { source: 'auto', target: 'ko', auto: true };
  }

  // Latin text without Vietnamese marks is English unless it reads like Vietnamese typed without marks ("anh dang o dau").
  // Neither list holds a word that is common in the other language (no "the / to / do / no / me / on / an / can / them").
  var VI_PLAIN = ' anh em chi oi khong ko hok dang dau roi chua duoc dc nha nhe vay gi toi minh biet lam sao nguoi ngay hom nay mai' +
    ' di ve uong ngu yeu thuong nho xin chao vang khoe dep qua nhieu tien nhung cung voi cho cua mot hai nhu thi la va co khi nao' +
    ' troi hieu noi viec nghi muon thich buon vui met doi roi luc gio dau biet tai bao lau chua nua nhe ha vao ra den gap ';
  var EN_PLAIN = ' i you she we they it is are am was were been have has had does did will would could should what where when why' +
    ' how who which this that these those there here and or but not yes with for from of at by about my your his her our their' +
    ' him us want need like love know think go come get got make take see look please thank thanks hello sorry good bad very' +
    ' much many some any all just now today tomorrow yesterday time night morning okay sure really right wrong too also if then' +
    ' because im dont cant its youre ill ive lets let one two three new old out up down back again more most only still yet' +
    ' already never always eat drink sleep work home money people friend doing going being miss wait tell say said give help ';
  function plainLatinLang(s) {
    var words = s.toLowerCase().replace(/['’]/g, '').split(/[^a-z]+/), vi = 0, en = 0;
    for (var i = 0; i < words.length; i++) {
      if (!words[i]) continue;
      var w = ' ' + words[i] + ' ';
      if (VI_PLAIN.indexOf(w) >= 0) vi++; else if (EN_PLAIN.indexOf(w) >= 0) en++;
    }
    return vi > en ? 'vi' : 'en';
  }

  /** Japanese kana => 'ja', Vietnamese-specific letters/diacritics => 'vi', other Latin text => 'en' (or 'vi' when it reads
   *  like Vietnamese typed without marks), else 'other'. */
  function guessForeignLang(text) {
    var s = String(text || '');
    if (/[\u3040-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/.test(s)) return 'ja';            // hiragana / katakana
    if (/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịĩọỏốồổỗộớờởỡợụủũứừửữựỳỵỷỹ]/i.test(s)) return 'vi';
    if (/[a-z]/i.test(s)) return plainLatinLang(s);
    return 'other';
  }

  /** Target is a foreign language => the reply also carries a Korean back-translation of the translation. */
  function wantsBack(target) { return isForeign(target); }

  /**
   * What to show / copy: foreign-language text first, Korean below.
   *  - Korean input (target vi/en/ja): foreign = translation, korean = back-translation of that translation
   *  - VI/EN/JA input (target ko):     foreign = original text, korean = translation
   * copyText = foreign + '\n' + korean
   */
  function makePair(original, r) {
    var foreign, korean, foreignLang, foreignRole, koreanRole;
    if (wantsBack(r.direction.target)) {
      foreign = r.text; korean = r.back || ''; foreignLang = r.direction.target; foreignRole = 'translation'; koreanRole = 'back';
    } else {
      foreign = String(original || '').trim(); korean = r.text;
      foreignLang = isForeign(r.sourceLang) ? r.sourceLang : guessForeignLang(foreign);
      foreignRole = 'original'; koreanRole = 'translation';
    }
    return {
      foreign: foreign, korean: korean, foreignLang: foreignLang, foreignRole: foreignRole, koreanRole: koreanRole,
      copyText: korean ? foreign + '\n' + korean : foreign
    };
  }

  /** 번역플 접속 코드: 4 groups of 6 (a-z, 2-9), e.g. abcdef-ghijkm-npqrst-uvwxyz. Pastes may carry spaces, quotes, zero-width chars. */
  var TOKEN_RE = /^[a-z2-9]{6}-[a-z2-9]{6}-[a-z2-9]{6}-[a-z2-9]{6}$/;
  function cleanToken(raw) {
    var s = String(raw || '').replace(/[\u200b\u200c\u200d\ufeff]/g, '').toLowerCase();
    var m = s.match(/[a-z2-9]{6}\s*-\s*[a-z2-9]{6}\s*-\s*[a-z2-9]{6}\s*-\s*[a-z2-9]{6}/);
    if (m) return m[0].replace(/\s+/g, '');
    var bare = s.replace(/[^a-z0-9]/g, '');
    if (/^[a-z2-9]{24}$/.test(bare)) return bare.replace(/(.{6})(?=.)/g, '$1-');
    return s.trim();
  }
  function tokenLooksValid(t) { return TOKEN_RE.test(String(t || '')); }

  /** Korean user-facing error message for an HTTP failure (the server usually sends its own Korean `error`). */
  function httpErrorMessage(status, serverMsg) {
    if (serverMsg) return serverMsg + ' (HTTP ' + status + ')';
    if (status === 401) return '번역플 접속 코드가 맞지 않아요. ⚙ 설정에서 다시 입력해 주세요. (HTTP 401)';
    if (status === 429) return '요청이 많아요. 잠시 후 다시 시도해 주세요. (HTTP 429)';
    if (status === 404) return '번역플 서버에 번역 창구가 없어요. 관리자에게 알려 주세요. (HTTP 404)';
    if (status >= 500) return '번역플 서버가 응답하지 않아요. 서버 PC가 켜져 있는지 확인해 주세요. (HTTP ' + status + ')';
    return '번역 요청 실패 (HTTP ' + status + ')';
  }

  function networkErrorMessage(err) {
    if (err && err.name === 'AbortError') return '응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.';
    return '번역플 서버에 연결할 수 없어요. 인터넷 연결과 서버 PC 상태를 확인해 주세요. (' + ((err && err.message) || 'fetch failed') + ')';
  }

  /**
   * Translate. opts: { token, mode, koTarget, fetchImpl, timeoutMs }
   * Resolves { text, back, sourceLang, direction, pair } (pair = makePair(): what to show/copy). Rejects with Error(korean message),
   * err.kind in 'nokey' | 'empty' | 'http' | 'network' (err.status for HTTP errors).
   */
  function translate(text, opts) {
    opts = opts || {};
    var f = opts.fetchImpl || (typeof fetch !== 'undefined' ? fetch.bind(typeof self !== 'undefined' ? self : this) : null);
    function fail(kind, msg, status) { var e = new Error(msg); e.kind = kind; if (status) e.status = status; return Promise.reject(e); }
    if (!String(text || '').trim()) return fail('empty', '번역할 텍스트를 입력해 주세요.');
    var token = cleanToken(opts.token);
    if (!token) return fail('nokey', '번역플 접속 코드가 없습니다. 오른쪽 위 ⚙ 설정에서 접속 코드를 입력해 주세요.');

    var direction = resolveDirection(text, opts.mode || 'auto', opts.koTarget);

    /** One request to the server. Resolves { text, back, sourceLang }. */
    function post(body) {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, opts.timeoutMs || 90000) : null; // the engine may take ~5-60 s
      return f(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TJ-Token': token },
        body: JSON.stringify(body),
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        return res.text().then(function (t) {
          if (timer) clearTimeout(timer);
          var data = null;
          try { data = JSON.parse(t); } catch (e) { data = null; }
          if (!res.ok || !data || data.ok !== true) {
            var kind = res.status === 401 ? 'nokey' : 'http';
            return fail(kind, httpErrorMessage(res.status, data && typeof data.error === 'string' ? data.error : ''), res.status || 0);
          }
          var tr = String(data.translation || '').trim();
          if (!tr) return fail('http', '번역 결과가 비어 있습니다. 다시 시도해 주세요.');
          return { text: tr, back: String(data.back_translation || '').trim(), sourceLang: String(data.source_lang || '').toLowerCase() };
        });
      }, function (err) {
        if (timer) clearTimeout(timer);
        return fail('network', networkErrorMessage(err));
      });
    }
    function done(d, dir) {
      var r = { text: d.text, back: d.back, sourceLang: d.sourceLang, direction: dir };
      r.pair = makePair(text, r);
      return r;
    }
    function same(a, b) { var n = function (x) { return String(x || '').replace(/\s+/g, ' ').trim().toLowerCase(); }; return n(a) === n(b); }

    if (!direction.cross) return post({ text: String(text), target: direction.target }).then(function (d) { return done(d, direction); });

    // Foreign -> another foreign language. Ask the server directly first (`source` tells it the text is not Korean). A server
    // that cannot do that hands the text back unchanged; then go through Korean: text -> Korean -> target (+ Korean check).
    return post({ text: String(text), target: direction.target, source: direction.source }).then(function (d) {
      if (!same(d.text, text) && isKorean(d.back)) return done({ text: d.text, back: d.back, sourceLang: direction.source }, direction);
      return post({ text: String(text), target: 'ko' }).then(function (k) {
        // nothing to translate (a name, "ok", numbers…): show it the plain way, original + what came back
        if (!isKorean(k.text)) return done(k, { source: 'auto', target: 'ko', auto: direction.auto });
        return post({ text: k.text, target: direction.target }).then(function (v) {
          return done({ text: v.text, back: v.back || k.text, sourceLang: direction.source }, direction);
        });
      });
    });
  }

  return {
    SERVER: SERVER, ENDPOINT: ENDPOINT, LANGS: LANGS, FOREIGN: FOREIGN, isForeign: isForeign,
    hangulRatio: hangulRatio, isKorean: isKorean, resolveDirection: resolveDirection,
    makePair: makePair, guessForeignLang: guessForeignLang, wantsBack: wantsBack,
    cleanToken: cleanToken, tokenLooksValid: tokenLooksValid,
    httpErrorMessage: httpErrorMessage, networkErrorMessage: networkErrorMessage, translate: translate
  };
});
