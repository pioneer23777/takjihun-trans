# takjihun trans

베트남어·영어·일본어 ↔ 한국어 채팅 번역 안드로이드 앱 — 텍스트·사진 번역(번역플 서버의 ChatGPT·Gemini, API 요금 없음), 실시간 카메라 번역(구글 번역 앱으로 연결).

- **앱 다운로드 (APK):** https://github.com/pioneer23777/takjihun-trans/releases/latest/download/takjihun-trans.apk
- **웹 화면 (앱이 불러오는 UI):** https://pioneer23777.github.io/takjihun-trans/

## 사용 방법 (한국어 안내)
1. 위 링크에서 APK를 받아 설치합니다 (처음 한 번은 "출처를 알 수 없는 앱 설치"를 허용해야 할 수 있어요).
2. 앱을 처음 열면 **⚙ 설정** 창이 자동으로 열립니다. **번역플 접속 코드**(6자리 4묶음, 번역플 서버 PC에서 받음)를 한 번만 입력하고 **저장**을 누르세요.
   코드는 이 휴대폰의 앱 저장소에만 저장되고, 번역 요청 시 번역플 서버(pioneer237.com)로만 전송됩니다. 앱·이 저장소에는 코드가 들어 있지 않습니다.
   텍스트·사진 번역은 번역플 서버 PC가 켜져 있을 때 됩니다. 사진 번역은 서버가 안 되면 기기 번역으로 자동 전환돼요(사진 화면의 엔진 버튼: 번역플 ↔ 기기).
3. **화면·기능·언어 추가**는 앱을 다시 설치하지 않아도 **다음에 앱을 열 때 자동으로** 반영됩니다 (인터넷이 없으면 마지막으로 받은 화면, 그것도 없으면 앱에 들어 있는 화면을 씁니다).
4. **앱 자체(네이티브) 업데이트**가 나오면 앱을 열 때 "새 버전이 있어요. 업데이트할까요?" 창이 뜹니다. ⚙ 설정 → **업데이트 확인** 으로 직접 확인할 수도 있어요.

---

## Developer notes (English)

Package `com.samatak.zalotranslator`, versionCode 12 / versionName 2.7, minSdk 24, targetSdk 35. Java wrapper + web UI.

> This public repo contains `docs/` (web UI + version.json), this README and the release-publishing workflow.
> The Android project (app/, Gradle files, launcher icon from a personal photo) is in the **private** repo
> `pioneer23777/takjihun-trans-app`, where GitHub Actions builds and verifies the signed APK (no PC needed);
> paths below refer to that project.

### Layout
- `docs/` — **the web UI** (index.html, app.js, core.js, style.css, icons…) + `version.json`. Published by GitHub Pages
  (branch `main`, folder `/docs`) at https://pioneer23777.github.io/takjihun-trans/. At build time Gradle task `syncWebAssets`
  copies `docs/` (minus version.json) into `app/src/main/assets/www/` (generated, git-ignored) = the offline fallback in the APK.
- `app/src/main/java/.../MainActivity.java` — WebView host. Loads `WebCache.START`; `shouldInterceptRequest` sends every GET under
  `https://pioneer23777.github.io/takjihun-trans/` to **`WebCache`**: network first (no-cache + ETag, per-launch cache-buster query),
  saved to `files/webcache/`; on network failure → last cached copy → bundled `assets/www`. All three are served under the same
  origin, so localStorage is shared. Other hosts (pioneer237.com) go straight to the network.
- `AndroidBridge` (JS interface): clipboard, `openPhoto`/`openLive` (native camera screens), `setServerToken` (app 2.2+: the 번역플 접속 코드
  for the photo screen, kept in private SharedPreferences), `appVersion`, `checkUpdate`; `syncSettings`/`getApiKey`/`getModel` are
  left from v2.1 (always empty; syncSettings only wipes an old xAI key).
- **Foreign → another foreign language (web 2.5.0):** in auto mode, text in a foreign language other than the selected one
  (English typed while 베트남어 is selected) is translated into the selected language with Korean underneath
  (`resolveDirection` → `cross: true`). `translate()` first asks the server directly (`{text, target, source}`); the server
  currently hands non-Korean text back unchanged for vi/en, so it then goes text → Korean (`target:'ko'`) → target. Text in the
  selected language itself still goes to Korean. Latin text without marks counts as English unless it reads like unmarked Vietnamese.
- **Voice picker (web 2.6.0, app 2.7):** ⚙ settings list each language with a voice and a tone select and a ▶ preview.
  `AndroidBridge.requestVoices(lang)` → `window.onNativeVoices({lang, voices, current, tone})`; `setVoice(lang, key, tone)` saves it on
  the phone. Hidden in a browser and in older apps.
- **Read aloud (web 2.4.0, app 2.4):** a 🔊 button next to each language of the result. In the app it calls
  `AndroidBridge.speak(text, lang, id)` / `stopSpeak()` (phone text-to-speech; the end comes back as `window.onNativeSpeakEnd(id)`),
  in a browser it uses the Web Speech API. An app without `speak` shows a "please update" toast. Every method checks that the main frame shows our Pages origin/path
  or the bundled-asset origin (`https://appassets.androidplatform.net`); navigation to any other site is opened in the external browser.
- `Updater.java` — on launch (2.5 s after start) and from ⚙ "업데이트 확인": fetches `version.json`; if `versionCode` > installed, shows
  "새 버전이 있어요. 업데이트할까요?" (업데이트 / 나중에 — 나중에 snoozes that version for 24 h). Downloads the APK in-app to
  `cache/updates/`, checks package name + higher versionCode, then opens the system installer via FileProvider
  (`REQUEST_INSTALL_PACKAGES`; if "이 출처 허용" is off it explains and opens that settings page, continuing on return).
- **Text translation (v2.2, web 2.2.0):** `docs/core.js` POSTs `{text, target}` to `https://pioneer237.com/api/tj/translate` with the
  번역플 접속 코드 in `X-TJ-Token` (entered once in ⚙ settings). The 번역플 server (module `server/tj-translate.js`, TJ-TRANSLATE-20261218)
  translates with its ChatGPT / Gemini tabs (same engine and rules as the Zalo messages), stores nothing, allows CORS only for this
  Pages origin and the bundled-asset origin, and limits 2 parallel / 30 per minute. No xAI key anywhere any more: web 2.2.0 erases a
  previously saved key from localStorage and from the native storage (`syncSettings('', '')`).
- **Photo translation (app 2.2, web 2.2.1):** ML Kit OCR on the phone, then all text blocks in one request
  `{texts:[…], target:'ko'}` to the same endpoint (TJ-PHOTO-20261218: up to 80 blocks / 6000 chars, translated in chunks of 20;
  answer `{translations:[string|null…]}`). Blocks the server skips, or any failure / no internet → on-device ML Kit. Web 2.2.1
  hands the code to the app with `AndroidBridge.setServerToken()` only when that method exists. Live camera stays on ML Kit.

### Build (GitHub Actions, private repo)
- Every push to the private repo's `main` runs *Build signed APK*: it copies the live `docs/` from this repo (bundled
  as the offline fallback), restores the signing key from encrypted Actions secrets, runs `assembleRelease` (arm64-v8a,
  ~20 MB), verifies the certificate SHA-256 `c22b742d…75ff39`, size < 25 MB and that no `xai-` key is inside, and keeps
  the APK as that repo's private pre-release `latest-build`.
- Launcher icon: user's selfie (adaptive icon, background #20282E). Not in this public repo.
- Release signing key (alias `takjihun`): only in the private repo's Actions secrets plus an offline backup.
  **Never commit it.** Updates must always be signed with this same key.

### Release procedure (future updates)
**A. Web-only change** (UI text, new target language in core.js/index.html, prompts, styling…):
1. Edit files in `docs/` (bump `WEB_VERSION` in `docs/app.js` so ⚙ settings shows the new "화면 v…"; if you add/rename files also update `docs/sw.js`).
2. Check no secrets: `rg -n "xai-[A-Za-z0-9]{20,}" .`
3. `git add docs && git commit -m "..." && git push` → Pages redeploys in ~1 min → the app shows it on its **next launch**. No APK needed.
   (Keep the bridge API backward compatible: guard new native calls with `typeof AndroidBridge.x === 'function'`.)

**B. Native change** (Java, manifest, permissions, new native screens):
1. Private repo: bump `versionCode` (+1) and `versionName` in `app/build.gradle`, push → CI builds + verifies → `latest-build`.
2. This repo: push a temporary branch `publish/vX.Y` containing `release/takjihun-trans.apk` (from `latest-build`) and
   `release/notes.md`. Workflow *Publish APK release* re-checks the certificate, creates release `vX.Y` marked **latest**
   with the asset **`takjihun-trans.apk`** (apps download
   `https://github.com/pioneer23777/takjihun-trans/releases/latest/download/takjihun-trans.apk`), then deletes the branch.
3. Update `docs/version.json` (`versionCode`, `versionName`, `notes` in Korean) and push **after** the release is up.
   Installed apps will offer the update on next launch.
