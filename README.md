# takjihun trans

베트남어·영어·일본어 ↔ 한국어 채팅 번역 안드로이드 앱 (xAI Grok `grok-4.3`) — 텍스트 번역, 사진 번역, 실시간 카메라 번역.

- **앱 다운로드 (APK):** https://github.com/pioneer23777/takjihun-trans/releases/latest/download/takjihun-trans.apk
- **웹 화면 (앱이 불러오는 UI):** https://pioneer23777.github.io/takjihun-trans/

## 사용 방법 (한국어 안내)
1. 위 링크에서 APK를 받아 설치합니다 (처음 한 번은 "출처를 알 수 없는 앱 설치"를 허용해야 할 수 있어요).
2. 앱을 처음 열면 **⚙ 설정** 창이 자동으로 열립니다. 본인의 **xAI API 키**(`xai-`로 시작, https://console.x.ai 에서 발급)를 한 번만 입력하고 **저장**을 누르세요.
   키는 이 휴대폰의 앱 저장소에만 저장되고, 번역 요청 시 xAI(api.x.ai)로만 전송됩니다. 앱·이 저장소에는 키가 들어 있지 않습니다.
3. **화면·기능·언어 추가**는 앱을 다시 설치하지 않아도 **다음에 앱을 열 때 자동으로** 반영됩니다 (인터넷이 없으면 마지막으로 받은 화면, 그것도 없으면 앱에 들어 있는 화면을 씁니다).
4. **앱 자체(네이티브) 업데이트**가 나오면 앱을 열 때 "새 버전이 있어요. 업데이트할까요?" 창이 뜹니다. ⚙ 설정 → **업데이트 확인** 으로 직접 확인할 수도 있어요.

---

## Developer notes (English)

Package `com.samatak.zalotranslator`, versionCode 6 / versionName 2.1, minSdk 24, targetSdk 35. Java wrapper + web UI.

> The public GitHub repo only contains `docs/` (web UI + version.json) and this README (see `.gitignore` whitelist).
> The Android project (app/, Gradle files, launcher icon from a personal photo) lives only on the build box in
> `/workspace/takjihun-trans/`; paths below refer to that full project.

### Layout
- `docs/` — **the web UI** (index.html, app.js, core.js, style.css, icons…) + `version.json`. Published by GitHub Pages
  (branch `main`, folder `/docs`) at https://pioneer23777.github.io/takjihun-trans/. At build time Gradle task `syncWebAssets`
  copies `docs/` (minus version.json) into `app/src/main/assets/www/` (generated, git-ignored) = the offline fallback in the APK.
- `app/src/main/java/.../MainActivity.java` — WebView host. Loads `WebCache.START`; `shouldInterceptRequest` sends every GET under
  `https://pioneer23777.github.io/takjihun-trans/` to **`WebCache`**: network first (no-cache + ETag, per-launch cache-buster query),
  saved to `files/webcache/`; on network failure → last cached copy → bundled `assets/www`. All three are served under the same
  origin, so localStorage is shared. Other hosts (api.x.ai) go straight to the network.
- `AndroidBridge` (JS interface): clipboard, `openPhoto`/`openLive` (native ML Kit camera screens), `syncSettings`/`getApiKey`/`getModel`
  (key kept in SharedPreferences too), `appVersion`, `checkUpdate`. Every method checks that the main frame shows our Pages origin/path
  or the bundled-asset origin (`https://appassets.androidplatform.net`); navigation to any other site is opened in the external browser.
- `Updater.java` — on launch (2.5 s after start) and from ⚙ "업데이트 확인": fetches `version.json`; if `versionCode` > installed, shows
  "새 버전이 있어요. 업데이트할까요?" (업데이트 / 나중에 — 나중에 snoozes that version for 24 h). Downloads the APK in-app to
  `cache/updates/`, checks package name + higher versionCode, then opens the system installer via FileProvider
  (`REQUEST_INSTALL_PACKAGES`; if "이 출처 허용" is off it explains and opens that settings page, continuing on return).
- **No API key anywhere** in source, web files or APK. The user enters it once in ⚙ settings (first run opens the dialog automatically).

### Build
```
export JAVA_HOME=/opt/android-tools/jdk-17.0.20.1+1 ANDROID_HOME=/opt/android-tools/sdk-full PATH=$JAVA_HOME/bin:$PATH
./gradlew assembleRelease -Parm64Only   # → app/build/outputs/apk/release/app-release.apk (~20 MB, signed)
./gradlew assembleDebug -PwithX86       # adds x86_64 libs for emulator tests
```
- Build box notes: SDK installed via `SDK_TEST_BASE_URL=https://mirrors.cloud.tencent.com/AndroidSDK/`; Google Maven via
  `maven.aliyun.com/repository/google` (settings.gradle) because dl.google.com is unreachable from the box.
- Launcher icon: user's selfie, cropped with PIL into `app/src/main/res/mipmap-*/ic_launcher{,_round,_foreground}.png`
  (adaptive icon = full-bleed photo foreground, background #20282E, no monochrome layer). Not in the public repo.
- Release signing key: `/home/box/agent-data/translator-keystore/` (alias `takjihun`), used automatically by app/build.gradle when present.
  **Never commit it** (.gitignore covers *.jks / password.txt). Keep it — updates must be signed with the same key.

### Release procedure (future updates)
**A. Web-only change** (UI text, new target language in core.js/index.html, prompts, styling…):
1. Edit files in `docs/` (bump `WEB_VERSION` in `docs/app.js` so ⚙ settings shows the new "화면 v…"; if you add/rename files also update `docs/sw.js`).
2. Check no secrets: `rg -n "xai-[A-Za-z0-9]{20,}" .`
3. `git add docs && git commit -m "..." && git push` → Pages redeploys in ~1 min → the app shows it on its **next launch**. No APK needed.
   (Keep the bridge API backward compatible: guard new native calls with `typeof AndroidBridge.x === 'function'`.)

**B. Native change** (Java, manifest, permissions, new native screens):
1. Bump `versionCode` (+1) and `versionName` in `app/build.gradle`.
2. Build `./gradlew assembleRelease -Parm64Only`; verify: `aapt dump badging` (label "takjihun trans", new versionCode),
   `apksigner verify --print-certs` (same cert SHA-256 c22b742d…ff39), size < 25 MB, and no key:
   `unzip -o app-release.apk -d /tmp/x && grep -raE "xai-[A-Za-z0-9]{20,}" /tmp/x` (must print nothing).
3. Publish: `gh release create vX.Y app/build/outputs/apk/release/app-release.apk#takjihun-trans.apk ...` — the asset **must be named
   `takjihun-trans.apk`** and the release marked latest, because apps download
   `https://github.com/pioneer23777/takjihun-trans/releases/latest/download/takjihun-trans.apk`.
   (Easiest: copy the APK to a file literally named takjihun-trans.apk and upload that.)
4. Update `docs/version.json` (`versionCode`, `versionName`, `notes` in Korean) and push **after** the release asset is up
   (`gh release create` makes the new release "latest", so the stable URL immediately points at the new APK).
   Installed apps will offer the update on next launch.
