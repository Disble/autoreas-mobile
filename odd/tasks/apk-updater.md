# apk-updater — store-free in-app updates from GitHub Releases

Objective: the app checks GitHub Releases for a newer APK on its own and installs it when the user taps "Actualizar". No store and no Bridge.
Branch: `feat/apk-updater` (worktree `autoreas-mobile-worktrees/apk-updater`, cut from `main` 7c7b556). Delivery: local merge to `main`, `ask-on-risk`. Runners: Jest (`bun run test`), Kotlin unit tests (`node scripts/run-kotlin-tests.mjs` / `scripts/lib/kotlin-tests.mjs`), gate `npx lefthook run pre-commit`.
Design: Claude Doc "Actualizaciones de la app sin tienda" https://claude.ai/artifact/HeH6cSAeG2cuWimbhNV4cS (Spanish; the source of the specs below).

## Specs

- **S1 — Automatic check, no Bridge.** Owner: "La base es buscar actualizaciones automáticamente y que puedan ser instaladas sin depender de ningún tipo de tienda." and "Debería ser esto independiente de bridge."
  - The app checks when it opens or comes back to the foreground, when the network returns, and when the user taps "Buscar actualizaciones" in Ajustes.
  - A stored timestamp skips automatic checks for 6 h after the last one. The manual button ignores it.
  - No periodic polling. Nothing reads or waits on Bridge.
- **S2 — Discovery.** The app GETs `https://github.com/Disble/autoreas-mobile/releases/latest/download/update.json`. No token. 404 or a network error means "no update" and the app stays quiet; the manual button shows the error. Fields: `versionName`, `versionCode`, `apkUrl` (a tag-pinned asset URL, never `latest`), `apkSize`, `apkSha256`, `signingCertSha256`, `minSupportedVersionCode`, `notes`. The app offers an update only when `versionCode` is greater than the installed one. A manifest that fails validation is treated as an error.
- **S3 — Notice.** When an update exists, the app shows a notice with the version number, the notes and the button "Actualizar". `minSupportedVersionCode` greater than the installed versionCode marks it as important.
- **S4 — Download and verify.** After the tap, the app downloads the APK with visible progress. The download resumes after a cut (HTTP Range). The app installs only an APK that passes these checks, in order:
  1. size and SHA-256 equal the manifest's;
  2. exactly one signer, whose SHA-256 equals both the installed app's own signer and the manifest's `signingCertSha256`;
  3. `packageName` equals the app's and `versionCode` equals the manifest's;
  4. never backwards: the app stores the highest versionCode it has seen and rejects any later manifest with a lower one.

  Any failure means "avisa y no instala".
- **S5 — Install.** The app installs through a `PackageInstaller` session with `REQUEST_INSTALL_PACKAGES`. It requests `USER_ACTION_NOT_REQUIRED` and declares `UPDATE_PACKAGES_WITHOUT_USER_ACTION` so one tap can be enough. When Android returns `STATUS_PENDING_USER_ACTION`, the app launches the system confirmation. If the "Instalar apps desconocidas" permission is missing, the app explains it and opens that setting. `STATUS_FAILURE_BLOCKED` (for example Samsung Auto Blocker) shows a message and is not retried.
- **S6 — Sync safety.** "Si hay una sincronización a medias, espera a que termine y luego instala."
- **S7 — After the update.** The existing `SyncRestartReceiver` restarts sync on `MY_PACKAGE_REPLACED`; nothing new is needed for that. A notification says "Actualizada a la versión X", and tapping it opens the app.
- **S8 — Release pipeline.** `release.yml` changes:
  1. Generate `update.json` from the APK's own badging.
  2. Fail unless `versionCode` is greater than the published `update.json`'s.
  3. Fail unless the APK signer SHA-256 equals the pinned `10a18376188a6c13e84300e0d36bb38b51e2a214dc56495d0c37eb084e6b8b7d`, the v2.8.2 signer read with `apksigner verify --print-certs`.
  4. Publish as a draft, upload the APK, `SHA256SUMS-android.txt` and `update.json`, then publish with `--latest`.
  5. Download `releases/latest/download/update.json` and compare it with the generated file.
  6. Add the two new permissions to the permission guard.

  The Kotlin tests of the new module join the native gate list. `docs/deployment.md` documents the change.
- **S9 — Analytics never block.** Owner: "Solo consideraría un bloqueante si la sync de animes core dejará de funcionar." Diagnostics/analytics are not part of this feature and must not gate it.

### Design contract (parent decision, binding on T1–T3)

Native module `modules/apk-updater/`:
- Expo module name `ApkUpdater`, Kotlin package `expo.modules.apkupdater`, Android `namespace "expo.modules.apkupdater"`.
- Every result is a tagged object. Nothing throws to JS except programmer errors.

| Member | Signature / result |
|---|---|
| `Function getInstalledVersion()` | `{ packageName: string, versionName: string, versionCode: number, signingCertSha256: string \| null }`. Lowercase hex with no colons. `null` if unreadable. |
| `Function getUpdaterState()` | `{ lastCheckAt: number \| null, highestVersionCodeSeen: number }`. Epoch ms. SharedPreferences `apk_updater`. |
| `Function recordCheck(atMs: number)` | Stores `lastCheckAt`. |
| `AsyncFunction fetchManifest(url: string)` | `{ status: 'ok', manifest }` \| `{ status: 'not_found' }` (HTTP 404) \| `{ status: 'error', reason: 'network' \| 'invalid' \| 'rollback', message }` |
| `Function canRequestPackageInstalls()` | `boolean` |
| `AsyncFunction openInstallPermissionSettings()` | Opens `ACTION_MANAGE_UNKNOWN_APP_SOURCES` for this package. |
| `AsyncFunction downloadAndVerify(manifest)` | `{ status: 'verified', path }` \| `{ status: 'failed', reason: 'network' \| 'storage' \| 'size_mismatch' \| 'hash_mismatch' \| 'signer_mismatch' \| 'package_mismatch' \| 'version_mismatch', message }`. Emits progress as `onDownloadProgress { downloadedBytes, totalBytes }`. |
| `AsyncFunction install(path: string, versionCode: number)` | `{ status: 'committed' }` \| `{ status: 'failed', reason: 'invalid' \| 'storage', message }`. Later outcomes arrive as `onInstallStatus { status: 'pending_user_action' \| 'failure', reason?: 'blocked' \| 'conflict' \| 'incompatible' \| 'storage' \| 'aborted' \| 'invalid' \| 'unknown', message? }`. Success kills the process, so no success event is sent. |

`fetchManifest` validates the manifest before returning it:
- `versionName` is a non-empty string and `versionCode` is a positive integer.
- `apkUrl` is `https://github.com/` or `https://objects.githubusercontent.com/`, and does not contain `/latest/`.
- `apkSize` is greater than 0.
- `apkSha256` and `signingCertSha256` are 64 lowercase hex characters.
- `minSupportedVersionCode` is an integer of at least 0, and `notes` is a string (it may be empty).

A manifest whose `versionCode` is lower than `highestVersionCodeSeen` returns `error/rollback`. Otherwise `highestVersionCodeSeen` is raised to `max(seen, manifest.versionCode)`.

`downloadAndVerify`:
- downloads to `cacheDir/apk-updater/<versionCode>.apk.part`, resumes with `Range` when the `.part` exists, and renames to `.apk` when complete;
- needs free space of at least 3× `apkSize`, otherwise `storage`;
- deletes other versions' files;
- runs the S4 checks in order: size, SHA-256, signer (`getPackageArchiveInfo` with `GET_SIGNING_CERTIFICATES`, exactly one signer, equal to the installed app's signer AND to `signingCertSha256`), then package and versionCode.

`install`:
- uses a `PackageInstaller` session with `MODE_FULL_INSTALL`, `setAppPackageName`, `setRequireUserAction(USER_ACTION_NOT_REQUIRED)` on API 31+, and `setInstallReason(INSTALL_REASON_USER)`;
- reports status through a `PendingIntent` broadcast to the manifest receiver `expo.modules.apkupdater.ApkInstallStatusReceiver`. That receiver launches `EXTRA_INTENT` with `FLAG_ACTIVITY_NEW_TASK` on `STATUS_PENDING_USER_ACTION` and forwards the status to the live module, which emits `onInstallStatus`;
- stores `pendingInstallVersionCode` before it commits.

`expo.modules.apkupdater.ApkUpdatedReceiver` handles `MY_PACKAGE_REPLACED`:
- It posts "Actualizada a la versión X" on the channel `autoreas-app-update`. Tapping the notification opens the app.
- It posts only when `pendingInstallVersionCode` equals the new installed versionCode, so adb or dev installs stay silent, and then clears the value.

Config plugin `plugins/withAndroidApkUpdater.js`:
- adds the permissions `REQUEST_INSTALL_PACKAGES` and `UPDATE_PACKAGES_WITHOUT_USER_ACTION`;
- adds both receivers with `exported=false`;
- is registered in `app.json` `expo.plugins` after `withAndroidForegroundSync`.

JS feature `src/features/app-update/`:
- **Native access.** A wrapper reaches the module through `requireOptionalNativeModule('ApkUpdater')`. When the module is missing, the updater is disabled and the UI is hidden.
- **Manifest URL.** It is the constant `https://github.com/Disble/autoreas-mobile/releases/latest/download/update.json`.
- **Shared state.** A module-level store, in the `sync-connection-store` pattern with `useSyncExternalStore`, holds the phases `idle | checking | up_to_date | available | downloading | verifying | waiting_for_sync | installing | needs_permission | error`. The headless runtime and the Settings card share it.
- **Triggers.** The triggers are AppState going to active, `expo-network` regained, and bootstrap. Automatic checks are skipped for 6 h after `lastCheckAt`. The manual check always runs.
- **Sync wait.** Before `install`, the feature waits while `getSyncConnectionSnapshot().kind === 'syncing'`, with a 120 s cap, then installs anyway.
- **Prompt.** `AppUpdatePrompt` is a HeroUI dialog mounted beside `BatteryExemptionPrompt` in `startup-boundary.helpers.ts`. It shows the version, the notes, download progress and "Actualizar".
- **Settings card.** `AppUpdateSettingsCard` sits in `SettingsScreen.tsx` after `SettingsPrivacyCard`. It shows the installed version, the status and the "Buscar actualizaciones" button.

Out of scope, each a separate change:
- the optional "Actualizar automáticamente" switch;
- removing the unused `expo-updates`;
- tolerance of an older Bridge (4xx → pending, capabilities);
- keystore backup and Google developer registration (owner actions).

## Tasks

| ID | Specs | Route | Status | Evidence |
|----|-------|-------|--------|----------|
| T1 | S2, S4, S5, S7 (native) | delegated writer (parallel unit A) | done, 888439b + de9d8be | Kotlin RED compile → GREEN 66 tests, koverVerifyDebug ok; plugin jest 25 ok; lintDebug blocked by worklets CMake on this path |
| T2 | S1, S3, S6, S4/S5 UI | delegated writer (parallel unit B) | done, 6761deb + de9d8be | RED module-not-found → GREEN 278 tests in touched suites; tsc, eslint, react-doctor 100 |
| T3 | S8 | delegated writer (parallel unit C) | done, 236e859 | workflow test RED 6/6 → GREEN; tests/scripts 127 ok; actionlint unavailable |
| T4 | all | parent: integration, gate, verifier, lab APK on device if available | partial: gate + verifier done; device test pending | see L8-L10 |

Route evidence: T1 to T3 are independent units with disjoint edit surfaces. Each is several files and 100+ lines, launched together: Writer trigger (a). T1 (install, signature) and T3 (CI release) name high-risk items 2 and 5, so an independent verifier runs at the end.

## Log

- L1 (2026-12-08, owner): "Quiero tener update automáticas en mobile sin pasar por la Play Store ni ninguna tienda. Hazte la investigación más arrecha que puedas para eso."
- L2 (2026-12-08, owner): "¿Por qué metes a bridge en esto? Debería ser esto independiente de bridge."
- L3 (2026-12-08, owner): "A ver, por si acaso, no sé si me hice entender bien. Con actualizaciones automáticas no me refería a que, ¿cuál es la palabra? A que la app tenga que hacerlo todo por su cuenta. Me refería a que automáticamente busque las actualizaciones y que el usuario pues ponga actualizar. O si es que quiere el usuario, pues que le ponga la opción actualizar automáticamente, pero eso ya es un tema aparte. La base es buscar actualizaciones automáticamente y que puedan ser instaladas sin depender de ningún tipo de tienda."
- L4 (2026-12-08, owner): "Lo único que te digo es que no puede ser un bloqueante parte una updater de Mobile las análitics. Solo consideraría un bloqueante si la sync de animes core dejará de funcionar. Las análitics incluso tienen un Swich para desactivarse. Eso nunca ha sido no será core."
- L5 (2026-12-08, owner): "Yes", answering "¿Empiezo a construir el actualizador?" Implementation authorized.
- L6 (2026-12-08, evidence): the v2.8.2 APK has only a V2 signer, with certificate SHA-256 `10a18376…8b7d`. The repository `Disble/autoreas-mobile` is PUBLIC.
- L7 (2026-12-08, parent): the three writers finished. The parent accepted one JS deviation from the contract: `recordCheck` runs only after `ok` or `not_found`, so a failed offline check does not block the "network regained" retry for 6 h. The parent also accepted these native choices: an invalid manifest passed to `downloadAndVerify` returns `version_mismatch`, and an unreadable signer returns `signer_mismatch`. In CI, `update.json` is generated in the `publish` job, the badging travels in the `release-apk` artifact, and `MIN_SUPPORTED_VERSION_CODE` is a workflow env constant (0).
- L8 (2026-12-08, parent): the full suite ran with 273 suites. One suite hung: a new settings test ran a failing `toBe` on test instances and pretty-printed the whole tree. The writer had reported it green, but its path pattern containing `(tabs)` matched no test, so that suite never ran. Fixed by comparing render order as numbers; 12/12 now pass. Fallow then flagged: the feature index.ts was unused (now imported through it); 4 dead exports in release-update-manifest.mjs (now private); validateManifest at cyclomatic 20 (now a rules table); describeAppUpdateStatus (now a lookup table); parseBadging and the CLI main (simplified). The audit now exits 0.
- L9 (2026-12-08, evidence): commits 888439b (native), 6761deb (JS) and 236e859 (CI) each passed the whole pre-commit gate. react-doctor scored 100/100. An independent verifier found every S# PASS by reading the code; the device behavior is unverifiable here. It reported one blocker, B1: `InputStream.readNBytes` is API 33+, so fetchManifest crashed on Android 7-12. It also noted unguarded API 26 calls and that a failed automatic check dropped an offered update. All three are fixed in the 4th commit, with RED observed for the Kotlin compile and the JS test.
- L10 (2026-12-08, native review): assess = high (escalated item 2), review_due true. START stopped with `lens_context_budget_exceeded` on the whole range 7c7b556..HEAD (5.4k lines). No authority was created. Per-commit review would need detached checkouts and is still pending.
- L11 (2026-12-08, owner): "No estoy en casa. Avanza por tu cuenta con lo que puedas sin mi." Tablet test is blocked: the lab build needs `.env.local`, and reading it is denied to the agent.
  - **Fallback: an emulator E2E** with the AVD Pixel_10.
  - **Scratch worktree** at `D:/w/au` (detached at efa75d1, short path because the long worktree path breaks the worklets CMake build). It has two local-only patches, never committed: manifest URL `http://10.0.2.2:8765/update.json`, and Kotlin allow-list `+ http://10.0.2.2:8765/`.
  - **Build:** prebuild OK, plugin output present in the merged manifest. `versionCode 100` / `2.9.0-test1` in `android/app/build.gradle`, `assembleRelease -PreactNativeArchitectures=x86_64`, signed with the debug key.
  - **Stopped:** Claude Code killed the build for low system memory, partway through the Gradle configuration of expo-dev-launcher. Gradle daemon and emulator stopped to free memory. Do not restart without the owner.
  - **Separately confirmed with curl:** `releases/latest/download/update.json` currently answers 302 then 404. The app maps that to `not_found`, which is silent on automatic checks.
- L12 (2026-12-08, owner): "Ya ejecuté", after copying `.env.local` into the worktree. The agent never read the file.
  - **Lab build:** run with `docker compose -p autoreas-mobile ... run -d eas-build lab`, it took 316 s and produced `dist/android/autoreas-mobile-2.8.2-lab-arm64-v8a-20261208T2323Z.apk`. The signer SHA-256 is `10a18376…8b7d`, equal to the pin. The badging has versionCode 39 and versionName 2.8.2, and it lists both new permissions.
  - **Install on the tablet:** `adb install -r` succeeded at 18:31:15 and kept the data. The installer is now `null` (adb).
  - **After the install:** `MY_PACKAGE_REPLACED` started `ApkUpdatedReceiver`, which posted no notification. That is correct, because this install was not started by the updater. There was no crash in logcat. `SyncForegroundService` is foreground again (`SyncRestartReceiver`).
  - **Not tested:** the UI flow. The tablet is locked with a PIN and dozing, and JS does not run behind the keyguard. The owner must open Ajustes → Actualizaciones → "Buscar actualizaciones". Expected result: "Todavía no hay información de actualizaciones publicada.", because GitHub answers 302 then 404 until a release ships `update.json`.
  - **Not done:** a real update test. It needs a published release newer than the installed one. A local versionCode-40 build was rejected, because it would collide with the next production versionCode.
