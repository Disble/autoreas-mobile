# Changelog

All notable changes to Autoreas Mobile are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The version itself is declared in exactly one place — `expo.version` in `app.json`.
`package.json` carries a copy only so tooling that expects one finds it, and the
release workflow fails when the two disagree. An entry here without a matching bump
there is a bug in the release, not a changelog style choice. See
`.claude/skills/mobile-release/SKILL.md`.

The Bridge's REST/WS contract is consumed by this app, so a release that requires a
minimum Bridge version says so explicitly under its heading.

## [Unreleased]

## [2.9.2] — 2026-12-09

Same Bridge requirement as 2.8.0: the sync reports need Bridge 2.8.0 or newer; catalogue sync works with any Bridge 2.0.0 or later.

### Changed

- The update dialog shows each step of an update (download, verification, install) as its own block with a progress bar and percentage, instead of a small line of text at the bottom.
- Release notes in the update dialog are rendered with their headings, bullets and bold text instead of raw Markdown symbols, and scroll when they are long.
- The title and the close button of every dialog now share one row.
- The published app is now built for 64-bit devices only (arm64), which covers current tablets and phones, and the download is smaller. It no longer installs on old 32-bit phones or on PC emulators.

## [2.9.1] — 2026-12-08

Same Bridge requirement as 2.8.0: the sync reports need Bridge 2.8.0 or newer; catalogue sync works with any Bridge 2.0.0 or later.

### Changed

- The app calls the desktop application "Bridge" everywhere in its text, instead of "PC". For example, "Esperando a Bridge", "Conexión con Bridge" and "Emparejar con Bridge".

### Internal

- A release is no longer marked as failed when GitHub takes a few minutes to show the new version as the latest one.

## [2.9.0] — 2026-12-08

Same Bridge requirement as 2.8.0: the sync reports need Bridge 2.8.0 or newer; catalogue sync works with any Bridge 2.0.0 or later. The updater itself does not use Bridge.

### Added

- The app checks for a new version on its own and shows a prompt with an "Actualizar" button. It downloads the update, checks that it is authentic and installs it, with no need to find the file by hand. This version still has to be installed by hand once; later ones arrive from the app.
- In Settings, the "Actualizaciones" card shows the installed version and lets you check for an update at any time.
- After updating, the app shows an "Actualizada a la versión X" notification.

### Security

- The app only installs an update signed with the same key as the installed version, with the published size and fingerprint, and never a version older than the one it already has.

### Internal

- Every release generates and verifies the `update.json` file the app reads, and checks that the APK is signed with the expected key.

## [2.8.2] — 2026-12-06

Same Bridge requirement as 2.8.0: the sync reports need Bridge 2.8.0 or newer; catalogue sync works with any Bridge 2.0.0 or later.

### Fixed

- Covers no longer disappear while Bridge is disconnected. Without an answer from Bridge the app only shows the covers it has saved: it changes and deletes nothing.
- If the cover list saved on the tablet is damaged, the app rebuilds it on the next connection with Bridge without deleting any image. Before, every card was left without a cover.
- Coming back to the app from the background no longer reads the covers again; they are read once when the app opens.
- An anime that arrived while the app was in the background keeps its cover when Bridge answers that it did not change.

### Internal

- Covers are now a feature of their own with a single owner (ADR 010), and the previous implementation is removed completely.

## [2.8.1] — 2026-11-14

Same Bridge requirement as 2.8.0: the sync reports need Bridge 2.8.0 or newer; catalogue sync works with any Bridge 2.0.0 or later.

### Fixed

- Background sync comes back on its own after the tablet restarts or the app is updated, without opening the app. Before, it stayed stopped until the next fallback check, which can take 15 minutes or more.
- The 15-minute fallback check no longer stays idle when the sync service is still open but has stopped syncing.
- If the notification permission is denied, background sync starts anyway; only the persistent notification is no longer shown.

### Removed

- The app no longer declares the "data sync" service permission, which it did not use; background sync keeps working the same.

### Internal

- The Notifee notification library was removed: the notification permission is requested with Android's own API.
- Unused background sync code was deleted, and the automatic mutation-testing check that had failed since the Expo 58 upgrade was fixed.

## [2.8.0] — 2026-11-08

**Requires Bridge 2.8.0 or newer for the new sync reports.** With Bridge 2.7.4 or older, catalogue sync keeps working, but the new reports wait on the tablet and episode changes stop reaching Bridge's history until Bridge is updated.

### Added

- The app now keeps a journal of its background sync: how many attempts ran in each hour and how each one ended, when Android stopped or refused the service, and when the tablet restarted. Bridge receives that journal, so when the tablet goes silent it is possible to find out afterwards what happened. At most 50 new reports are sent per day.
- When a background sync fails, Bridge receives the step it failed at.

## [2.7.1] — 2026-11-02

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Fixed

- Anime covers are no longer deleted when the app cannot connect to Bridge. Before, a night with Bridge turned off could leave every card without a cover until the next connection; now the app only deletes a cover after Bridge confirmed it is no longer needed.
- If Android closes the app while it is saving the cover list, the app no longer loses that list when it opens again.

## [2.7.0] — 2026-10-27

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Changed

- The app moves to Expo SDK 58 and React Native 0.88, which includes an Android fix for screen measurement in split screen, the scenario in which the buttons stopped responding.
- The app is ready for Android 16.
- The app now reaches the edges of the screen: there is no longer an empty strip under the status bar or behind the navigation bar.

### Fixed

- The anime list and the Settings screen are no longer covered by the header: the days panel is fully visible from the top.

### Internal

- Background sync now records a real device database error (busy, read-only or damaged) as a failure, instead of treating it as a cycle with nothing to do. A database that does not yet have a new table or column is still handled as before.
- Native tests always use the same database simulator, which removes an intermittent test failure that did not affect the app.

## [2.6.0] — 2026-10-26

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Changed

- The chapter + and − buttons respond to every tap without waiting for the previous one to finish saving: going from chapter 1 to 10 in a row no longer loses taps.
- The chapter buttons no longer dim while a change is being saved. They stay blocked in the same cases as before: last chapter, finished or paused anime, and the chapter limits.

### Internal

- Chapter saving uses the asynchronous API of the local database, so writing on the device no longer holds the screen for the length of the transaction.
- The chapter you see before it is saved comes from an in-memory projection that retires itself as soon as the durable row contains it. The local schema, the outbox format and sync with Bridge do not change.

## [2.5.1] — 2026-10-25

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Fixed

- Changes waiting to be sent to the Bridge are no longer lost when the Bridge answers that authentication failed. They stay on the tablet and go out on the next sync: opening or resuming the app, tapping the sync control, or reconnecting. Before, those changes were set aside without any notice and never retried.

## [2.5.0] — 2026-10-23

Works with any Bridge 2.0.0 or later. The new screen reports need Bridge 2.4.0: with an older Bridge the app works as before, but its diagnostic reports wait on the tablet until the Bridge is updated, so update the Bridge first.

### Added

- Keep the anime's title pressed on its card to copy it. A message at the bottom confirms "Título copiado", and the name can be pasted in any other app.

### Internal

- The app now notices when the screen takes two seconds or more to respond after a touch, after coming back from the background, or after a split-screen resize, and reports it to the Bridge, so the rare "buttons stop reacting" freeze leaves evidence. The report carries no anime data and respects the diagnostics switch in Settings.
- Adds the system clipboard library, so this version is a full new APK.

## [2.4.0] — 2026-10-22

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Added

- The "Cambiar estado" sheet now has a "Guardar" button, like the rating sheet. Tapping a state only selects it; the change is applied when you press "Guardar", and closing the sheet without saving changes nothing.

### Changed

- Scrolling a long list of animes is smoother: stutter while scrolling dropped to less than half on a tablet with 14 cards.
- The watched count on each card is shorter: "3 vistos" (or "1 visto") instead of "3 capítulos vistos".
- The line above the list shows just the count: "3 animes", "1 anime" or "Sin animes", plus the date on today's filter ("3 animes · Mié 21 oct").
- The rating sheet is titled "Tu nota".
- The chapter + and − buttons no longer animate the count or vibrate; they still change the count exactly as before.
- Syncing with Bridge or tapping + and − no longer redraws every card in the list, only the ones whose data changed.

### Fixed

- A rating picked and not saved in the rating sheet no longer shows up selected on the next anime you open it for. The sheet always opens on that anime's saved rating, or none.

## [2.3.2] — 2026-10-21

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Changed

- The "Cambiar estado" sheet now shows the anime's name under its title, and each state is a simple row with a coloured dot (blue for Viendo, green for Finalizado, amber for En pausa, red for No me gustó). The current state has a soft grey fill and a blue check. The icons and the short descriptions are gone.
- The "Reanudar" button on a finished or paused anime is now grey with white text, like the page and folder buttons beside it, with a larger play icon.

## [2.3.1] — 2026-10-21

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Fixed

- An empty list no longer says the same thing twice. The line above the list always shows the count, now also at zero ("Ningún anime para ver", or "Ningún anime · Mié 21 oct" on today's filter), and the message in the middle explains why it is empty.
- The empty "Ver hoy", "Sin ver" and "Visto" lists now explain the premiere stage instead of suggesting another day or a manual sync: "Hoy no hay estrenos para ver.", "No hay estrenos pendientes esta temporada." and "Todavía no viste ningún estreno esta temporada.", each with its own hint.
- The "Visto" filter counts its animes as watched ("12 animes vistos") instead of "para ver".
- The weekday empty-state hint now reads in neutral Spanish: "Cuando Bridge sincronice animes para este día, aparecerán aquí."
- Screen readers no longer announce "Alternar episodios restantes" on a card that has no remaining episodes to show.

## [2.3.0] — 2026-10-21

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Changed

- The sync status no longer takes a block above the list. It is now a button in the top bar, the same on phone and tablet, showing a coloured dot: green when everything is up to date, blue while syncing or with changes waiting to be sent, amber while waiting for the Bridge, red when a change was rejected, and an icon instead of the dot with no Wi-Fi or in local mode.
- The dot gently pulses while syncing, and stays still when the system's reduce-motion setting is on.
- Tapping the sync button opens a "Sincronización" sheet with the current state, a short description and its actions.
- A warning above the list now appears only when a change was rejected or the Bridge has been unreachable for more than 72 hours.
- On tablets the filters sit in a floating rounded panel. The selected filter has a soft accent fill, "Estrenos" is a group title, and a count of 0 is hidden.
- On phones the filter row shows an "Estrenos" separator and scrolls by itself to the selected filter.
- The list scrolls inside a container with rounded corners, so cards are clipped with a rounded edge instead of a straight cut.
- The card's info line uses one text size; the chapter count stands out by colour alone.
- Changing chapters is answered on the card itself: the count jumps briefly, the `+` button pulses and the device gives a light vibration. No extra message appears for changes the card already shows.

### Fixed

- After rotating the device, closed sheets no longer show up over the screen.

### Internal

- A lint rule now requires every sheet to use the shared sheet content component that prevents the rotation problem.

## [2.2.1] — 2026-10-21

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Fixed

- Choosing an anime's state by hand now changes only the state: the watched chapters and the viewing dates stay exactly as they were.

### Internal

- Repository tooling now ignores machine-local assistant work folders, so they cannot be committed by accident.

## [2.2.0] — 2026-10-20

Works with any Bridge 2.0.0 or later; nothing in the Bridge contract changed.

### Changed

- Anime cards are redesigned: the title sits above one line that reads the watched chapters, the state and the note together (for example `1 capítulo visto • Viendo • Nota 4/6`), with no coloured state chip beside it.
- The watched-chapter count reads a little brighter than the state and the note, so it stands out on the line, and the parts of the line are separated by a round dot.
- Every icon on the card uses its outline style. The page, folder and note star sit together on the left, and the chapter buttons on the right show only `−` and `+`, with no number between them.
- The note star now sits with the page and folder shortcuts and opens the note sheet; it only appears on animes that can be rated this season.
- The title and the chapter line sit close together, with more room before the buttons, so each card reads as a title group and an actions row.
- Cards with a one-line title no longer leave an empty strip under the buttons, and in the two-column tablet layout the two cards of a row share the same height with their buttons lined up.
- The note sheet shows the six ratings on one track: your saved note is filled, a new choice is ringed in violet, and a short `3 → 5` line above shows the change before you tap `Guardar`. The sheet no longer repeats the anime title, the Bridge's note or any sync wording.
- Sync status is now shown only once, in the card above the list; cards and the note sheet no longer describe it.

### Internal

- The Inter font weights are registered under one name each, so every weight the app asks for is the one it loads, and two theme files nothing used were removed, leaving one base theme in light and dark.

## [2.1.0] — 2026-10-18

Works with any Bridge 2.0.0 or later. A Bridge that does not know the new request id simply ignores it.

### Internal

- Every request a sync sends to the Bridge, in the foreground or in the background, now carries an id naming its sync and its place in it. The Bridge can match each request it receives to the app's own sync logs, which makes a failed or stuck sync much easier to trace. Requests outside a sync (screens, pairing, covers) are unchanged.

## [2.0.0] — 2026-10-18

Requires Bridge 2.0.0 or later. This version and Bridge 2.0.0 must be installed together: older versions of the app no longer get season data from Bridge 2.0.0, and this version gets none from an older Bridge.

### Fixed

- Season mode now turns on with the rest of your anime list, even when the app was in the background, so you can rate the animes in "Ver hoy" as soon as the season opens.
- Covers of animes that arrive while the app is in the background are now downloaded in the background too, so those animes open with their cover.
- On a season card, the cover now fills the whole card height instead of leaving an empty space below it.
- On a tablet in full screen, the day sidebar shows again instead of the phone layout.

### Changed

- Each anime's season, and the grade you gave it, now arrive with the anime itself instead of from a separate season check, so they stay up to date in the same sync as everything else.
- A season rating now carries the season you gave it in. A rating made offline for a season that has since closed is kept for review instead of landing in the new season.
- After the Bridge accepts a rating, the app picks up the recorded grade in the same sync.

### Internal

- The app's database drops its separate season cache and stores the season with each anime. This change cannot be undone by installing an older version.

## [1.13.1] — 2026-10-17

### Fixed

- Tapping a folder button no longer starts a sync with the Bridge; opening a folder now just opens it.
- Tapping a folder button a second time no longer shows "No se pudo abrir la carpeta" with an "activity is already started" error; every tap opens My Files again.

## [1.13.0] — 2026-10-17

### Changed

- Your anime edits and season ratings now leave the tablet from a single queue, one at a time and in the order you made them, whether the app is open or in the background. Season ratings no longer wait in a list of their own.

### Fixed

- Edits made while the app and the background sync were both running no longer overwrite each other or get lost.
- An edit the Bridge refuses no longer holds back the edits queued behind it for the same anime.
- When an edit clashes with a change made on the Bridge, the app retries it against the Bridge's latest version, and gives up after three tries instead of retrying forever.
- An edit to an anime whose Bridge version the tablet did not know yet is checked against the Bridge first instead of being sent blind.
- Edits the Bridge cannot place are kept and settled automatically later, instead of being dropped.
- The tablet catches up as soon as the connection to the Bridge drops and comes back, without waiting for the next periodic check.
- The sync status no longer shows a waiting state while the Bridge is answering.
- Unpairing now also clears the edits queued for the old pairing.
- The folder button now shows up on its own when an anime's folder reaches the tablet after the anime, as happens with animes created from Season. It used to stay hidden until the app restarted or you tapped "Volver a buscar".
- Anime covers keep their poster shape instead of stretching into a tall strip on taller cards.
- The season status and "Disponible para calificar" share one row, so cards are shorter.

### Internal

- The local database is upgraded on first launch: queued season ratings move into the anime queue and their old table is removed, and unused sync diagnostic columns are dropped. Going back to 1.12.0 afterwards requires reinstalling and pairing again.
- The old JavaScript background sync and its leftovers are removed; background sync runs only in the native service.

## [1.12.0] — 2026-10-15

### Added

- Open an anime's folder on the tablet from its card. Choose the folder where you keep your animes once, and each anime with a folder there gets a folder button that opens it in My Files, in the other half of the screen when you are in split screen. A page button opens the anime's page in the browser. Settings shows how many animes found their folder and lists the folders without anime. Works with any PC version; a PC that also sends folder paths matches more animes.

### Internal

- The local database gains an optional column for the folder path the PC sends. Going back to 1.11.0 leaves it unused and keeps your catalogue.
- Anime folders are read by a small native module that lists each folder in one step, off the main thread. On the test tablet, finding the folders went from about 5.7 s, with the app frozen, to about 0.5 s.

## [1.11.0] — 2026-10-15

### Added

- An anime card now shows "Ep. 7 · 45 min" when the next episode you have to watch is a long one, using the episode durations your PC already knows. The mark works offline, and animes already on the device get their durations the next time you open the app. A PC that does not send durations yet simply shows no mark.

### Changed

- A change from your PC that this version cannot understand is now ignored and reported in the diagnostics, instead of being guessed at. Before, such a change could overwrite an anime with values the PC never changed.

### Internal

- New local database column for episode durations, added in place on devices that already have data.

## [1.10.0] — 2026-10-08

### Changed

- Settings now opens with a single sync status that says whether your changes are safe and reaching your PC, with one button for what to do next: sync now, retry, or pair a PC.
- A PC that is turned off is no longer shown as an error. Changes waiting for it appear in a neutral tone, a gentle reminder appears only after three days without a sync, and red is reserved for a PC that answers but rejects your changes.
- Settings no longer suggests re-pairing just because the PC is unreachable; re-pairing stays available in the new "Conexión con la PC" card.
- The background sync section is a single line when everything works and only lists what needs fixing, such as the battery exemption, each with its own button.
- Sync messages across the app talk about your PC and this device instead of the bridge, and no longer call a tablet a "teléfono".

### Removed

- The grid of technical sync counters and the raw last-error message in Settings. That information still reaches your PC through the diagnostics switch, now labelled "Enviar diagnóstico a la PC".

## [1.9.2] — 2026-10-07

### Fixed

- The confirmation shown before rebuilding a damaged local database no longer stretches across the whole screen on tablets: it now appears centered at a comfortable reading width, over a dimmed background, with its warning clearly separated from the buttons.

## [1.9.1] — 2026-10-06

### Fixed

- The battery exemption dialog no longer stretches across the whole screen on tablets: it now appears centered at a comfortable reading width, over a dimmed background, with the title and description grouped and clearly separated from the buttons.

## [1.9.0] — 2026-10-06

**The app now tells you when Android may stop background sync to save battery.** Until now the battery exemption that keeps sync running with the app closed was only reachable from the bottom of Settings, so most people never found it.

### Added

- Right after pairing with the Bridge, the app explains why the battery exemption matters and offers to enable it with one tap. It asks only once, and only when the device is not already exempt; declining is respected even if you pair again later.
- If you declined and background sync later stops running for a couple of hours, the app shows one last reminder. After that, the option stays in Settings.

### Changed

- In Settings, the battery exemption row is now highlighted as a warning, with a clear "Activar excepción" button, whenever the exemption is missing.

## [1.8.0] — 2026-09-28

**A damaged local database no longer leaves the app stuck.** When the device's database fails its integrity check, the app now explains what happened and offers to configure Mobile again, instead of showing the same fatal message on every launch. Nothing is deleted without one explicit confirmation, and the app says plainly that changes made in Mobile and not yet sent to the Bridge may be lost.

### Added

- If the local database is damaged, the app can rebuild it: it stops background writers, closes the database, deletes it together with its journal, write-ahead and shared-memory files through Android's SQLite API, prepares a clean one, and returns to the usual setup and pairing flow. With the Bridge off, setup stays open with the option to connect later, and the catalogue is never shown as if recovery had finished.
- Startup now tells a damaged database apart from an incomplete schema. A damaged file is reported as damage, is never retried and never has migrations run over it, while a missing table or column keeps its single repair attempt.
- When startup fails for a reason that can clear on its own, the app says so and suggests closing and reopening it.

### Changed

- Recovery asks for confirmation once per attempt, in the user's own terms. If the reset itself fails, the app explains it and offers opening Android's app settings as a last resort, warning that clearing storage deletes all app data and settings.
- The app's Spanish copy is written in neutral Spanish throughout.

### Fixed

- Opening the app no longer repeats schema preparation over a damaged database on every launch, the loop that made the app unusable until it was reinstalled. A device with this failure showed the fatal card with the schema-validation reason and a null code.

### Internal

- Background sync's native owner, the foreground service and the periodic WorkManager floor, now runs in its own Android process, so Android's SQLite and the JavaScript engine's SQLite no longer open the same database file from one process. That configuration is the one the offline lab reproduced as silently lost committed writes.
- The native owner waits for the foreground's schema stamp before opening or writing the database, and it no longer creates the file on a fresh install.
- Background ticker ownership is answered from the system alarm token, so a secondary process sees the same answer as the main one.
- A reset deletes the write-ahead and shared-memory files as well, because a stale write-ahead log left beside a fresh database can bring previous content back.

## [1.7.0] — 2026-09-26

**Chapter actions can now send diagnostics to Bridge 1.15.0 or newer.** Older Bridges do not receive these new observations; catalogue sync remains available. This release also changes how Android schedules background sync. The new native WorkManager floor has been observed scheduled and skipping while the foreground service owns sync; its own FGS-off execution has not yet been observed on a device.

### Added

- Chapter increment and decrement actions now record durable, identifiable observations of the action and its sync outcome, which the app can deliver when the Bridge supports `episode_action` (Bridge 1.15.0+).
- Settings now distinguishes diagnostics that the Bridge rejected, observations this build cannot classify, rows removed after the retention limit, and rows shed because the local outbox reached capacity. An unreadable measurement is omitted rather than shown as zero.

### Changed

- Android's periodic background fallback now uses a native WorkManager worker rather than a JavaScript background task. It leaves the native foreground service's ticker in place and skips an attempt when that ticker already owns background sync.
- The app retires a previously scheduled Expo background job after confirming the native floor is enqueued. Foreground catalogue sync still applies changes through the app's existing path.
- The outbox retains older diagnostic observations when it reaches capacity, shedding the newest overflow and recording the loss. Unclassified observations and version-mismatch responses without a code have a bounded retention window; a diagnostic kind that the Bridge does not serve remains queued for a compatible Bridge.

### Fixed

- Opening or returning to the app now refreshes the persisted background-sync registration and service state after a bounded settle window, including while registration remains pending; disabling sync cannot let a late registration revive the status. Device re-observation later showed registered status and an active foreground service, though an immediate post-install snapshot still showed an older mode while the service was up.
- Diagnostics rejected solely because a Bridge does not yet serve their kind are retained for a compatible Bridge. Native and foreground delivery now agree on which responses permanently reject a record, and removal counters only advance after confirmed deletion.
- Background delivery now attempts queued diagnostics from the native engine and respects the diagnostics switch; native `episode_action` observations are accepted without dropping native cycle telemetry.
- Native sync rejects malformed genre arrays before storing incoming anime data, keeping the local catalogue schema valid.

### Internal

- Added nullable diagnostics disposition and reaping columns in migrations 0014 and 0015, with matching repair definitions for existing installations; older APKs leave these columns unread.
- The release workflow pins Node 24-compatible actions and Ubuntu 24.04, caches Gradle work, and runs a conditional native test/lint job alongside the APK build. Local Docker builds use the dependency lockfile, track the latest EAS CLI, and write named APKs under `dist/android/`.
- Per-file sync coverage gates, shared JS/Kotlin reconcile fixtures, native unit tests and an on-demand core mutation suite strengthen validation of the two sync engines.
- Device evidence is partial: the native foreground service completed background attempts and the native floor was enqueued and observed skipping while that service was active. A new FGS-off worker attempt, disable-path status on device, failure/watchdog behavior and a new 24-hour observation remain unverified for this candidate.

## [1.6.0] — 2026-09-23

**Background sync no longer depends on the app's JavaScript to keep going.** On the tablet, a routine Android System WebView update killed the app roughly once a day. Android brought the process back a minute later, but the part that was supposed to restart sync ran inside a JavaScript engine that stays frozen when the app has no screen, so sync stayed down, pending changes piled up, and a background wake lock was held until Android disabled it. The persistent sync service, its schedule and every sync attempt now run in native Android code that needs no screen and no JavaScript.

**Nothing new is asked of you.** Keep the battery exception from 1.5.0 granted; the native service relies on it to restart itself in the background.

### Changed

- The persistent sync service is now native. After Android kills the app for any reason other than a force-stop, the next scheduled tick restarts the service and syncs, without you opening the app. Measured on the tablet: back within a minute after an app update, and within about a second when Android simply kills the process.
- When your PC or the Bridge is off, a background sync attempt now gives up in about a second and a half and leaves your pending changes untouched, instead of waiting on a connection that will not come.
- The persistent notification now belongs to a new "Sync continuo" notification channel. If you had silenced the old one, adjust the new one in Android's notification settings.
- Opening the app restarts the sync service if it is not running, so the notification may briefly reappear when you open it.

### Fixed

- Changes you make on the tablet while the app is closed now reach your PC within a sync interval of the Bridge being reachable, instead of waiting until you open the app. Two changes stuck for hours on 1.5.0 synced within minutes of installing this build, with the app closed.
- Settings now records background sync attempts ("Último intento", last synced count). The screen picks up new values the next time you open it rather than live.

### Internal

- The background sync path no longer uses the Notifee foreground service, the JavaScript sync runner, the headless watchdog or the per-tick JavaScript wake lock; about 3,400 lines of that path were removed.
- Native Kotlin code now has unit tests (84), run by the pre-commit hook whenever native module files change and by the release check before the build, together with Android lint for the two sync modules.
- The local Docker build takes about 4.5 minutes instead of about 10, builds only the architecture you need (configurable, see `docs/local-android-build.md`), and now fails loudly instead of reporting success when every attempt fails.
- Not yet verified: a full 24 hours on the tablet with this build. That observation starts with this release.

## [1.5.0] — 2026-09-22

**Background sync could die overnight and never come back, and this release gives it a way back.** On the tablet the persistent service stopped at 02:12 and stayed down: the app kept waking, but with no service running Android treated it as ordinary spare memory and killed it twice before morning. Two things caused it. The alarm that paces the sync was delivered to a listener that dies with the app's screen, so the first missed delivery ended the cadence permanently; and nothing was allowed to restart the service from the background, because Android only permits that for apps the user has excused from battery optimisation.

**One thing is asked of you, once.** Settings now has an "Excepción de batería" row. Until you grant it, the app cannot restart its own sync service after Android stops it, and this release's main fix cannot do its job. Everything else keeps working without it.

### Added

- Settings shows whether the app is excused from Android's battery optimisation, and offers to ask for it. The row updates when you come back from the system dialog, so it reflects what you actually chose.
- Sync now notices when its persistent service has stopped and starts it again by itself, on the next time Android wakes the app.

### Fixed

- The sync cadence no longer dies on a single missed tick. The alarm is now delivered to a listener that survives the app being closed or killed, and each delivery schedules the next one, so a lost tick costs one interval instead of everything.
- Stopping sync now really stops it. The alarm only re-arms itself while sync is meant to be running, so a stopped service can no longer leave the tablet waking up every minute for nothing.

### Changed

- The persistent sync service now keeps running for days at a time rather than until the next time Android reclaims memory, provided the battery exception above is granted.

### Internal

- Corrected a wrong assumption in the alarm code: Android delivers these alarms at most once every nine minutes while dozing, not once a minute. The sync interval is unchanged, since the catch-up rule tolerates the real floor just as well.
- The release check now verifies all six permissions and the new alarm receiver actually reached the published APK, instead of four permissions.
- Recorded the device evidence, every decision and the one open question -- a lint rule whose nesting limit is below what the UI library can produce -- in `odd/tasks/background-service-multiday-survival.md`.

## [1.4.1] — 2026-09-22

**This is a fix for an app that could refuse to open.** After 1.4.0 the app could end on "No pudimos iniciar la app" while the data on the tablet was perfectly fine: the app allowed the database to wait for a lock for exactly as long as it allowed the whole startup to take, so one busy moment had no room left to resolve. Reopening usually worked, which is what made it look random.

### Fixed

- Opening the app no longer fails when the local database is briefly busy; the app now waits the short lock out instead of giving up at the moment the wait was about to succeed.
- A startup that hits a real problem can now be told apart from one that was only slow, and every startup failure is written to the device log instead of disappearing.

### Changed

- If startup takes longer than usual, the loading screen says so and keeps working, rather than staying silent and then showing an error.

### Internal

- Recorded the investigation, the decisions and the one remaining known gap -- the app and the background sync engine can still contend for the local database while the schema is prepared -- in `odd/tasks/startup-contention-resilience.md`.

## [1.4.0] — 2026-09-21

**Background sync is what this release is about, and two limits travel with it.** The sync status shown in Settings can lag: with the background engine now owning the cycle, the "last attempt" and "last success" values there are no longer updated, so until the next release treat the anime list itself as the truth about whether a change reached your PC. And while your PC is off, an attempt started by Android's own scheduler can still take up to ten seconds before giving up; the tick that runs while the app is open already gives up in under two seconds.

### Added

- Changes you make on the phone now reach your PC while the app is closed. Sync runs in the app's native layer instead of a JavaScript timer, so Android can no longer suspend it half-way and leave the transfer parked forever.
- Every sync attempt is written to its own log on the device, so a transfer that did not finish can be told apart from one that never started.

### Changed

- With your PC off, the app now checks whether it can reach it before doing any work, instead of opening a connection and waiting for it to time out.

### Fixed

- Sync no longer gets stuck when the app is closed. The old code could take the "one transfer at a time" lock and never release it; the lock is now tied to a token that belongs to a single attempt, so an attempt that died can no longer block the next one or overwrite its result.
- An attempt that dies mid-flight — the phone killing the app, the system stopping the job — is now cleaned up before the next attempt starts: its half-finished state is abandoned and its batch returns to the queue.
- A transfer that failed is no longer reported as still running. The "attempts that never closed" counter was counting old failures forever instead of the present one.
- The app no longer keeps the CPU awake for the whole time the sync service is running, only while a transfer is actually happening, and sync schedules its next tick with an alarm that survives deep sleep instead of one that stops waking up once the screen has been off for a while.
- The attempt limit now actually fires. It was measured against a clock that stops while the phone sleeps, so a stuck transfer could run for minutes instead of the intended thirty seconds.
- An attempt with nothing to send now still asks your PC for changes, instead of closing early and waiting for the next round.
- The sync engine's native modules were not being registered at all, which is why every background attempt was a silent no-op. They are registered now.
- The sync service declares the Android 14+ service type it actually is, so the system no longer refuses to start it, and the ticker now starts from the same place the service does, before the notification is awaited, so a slow notification no longer means a ticker that never starts.

### Internal

- The sync cycle, its journal and its HTTP transport now live in a native Kotlin module with a thirty-second watchdog whose clock counts sleep; the JavaScript cycle remains as the fallback for a build where that module is missing.
- Queue changes, the sync lock and the journal are written through ownership-checked statements, so an attempt that lost its lock stops writing instead of overwriting state it no longer holds.
- The device acceptance instrument grew to twelve checks and reads its own verdicts from the device, and the lab build profile it runs against is debuggable by construction while production is not.
- Degraded native seams now record a diagnostic event on the device in addition to the cable-channel log line, so a missing native module is visible in production rather than only over USB.

## [1.3.0] — 2026-09-15

**Cover art requires Bridge 1.13.0 or newer.** Everything else in this release works against an older Bridge; covers simply stay as the placeholder illustration until you update it.

### Added

- Anime cards now show cover art. Each cover is downloaded once and kept on the device, so your list looks the same with or without a connection — covers are there when you open the app on the bus, on a plane, or with the Bridge PC turned off. An anime with no cover shows the same night-scene illustration the Bridge desktop app uses in that spot.
- Covers keep themselves current without you doing anything. When you change an anime's cover in the Bridge, the new one arrives within seconds. If you replace the image file on your PC keeping the same name, the app picks it up within a day, or immediately if you pull down to refresh.
- Pulling down to refresh now also checks every cover, not just your anime list. That is the quickest way to bring in an image you just changed on the PC.

### Changed

- The anime card was rebuilt around its cover: the image sits flush on the left, with the title, the progress and the chapter buttons to its right, and more breathing room between the text and the buttons.
- Tablets in landscape now show two cards per row instead of three, so long titles are readable instead of being cut off, and every card in a row is the same width.
- Corners are slightly less rounded across the whole app, cards, sheets, chips and fields alike.

### Fixed

- A cover no longer disappears when its image file is moved or deleted on the PC. The app keeps the copy it already downloaded and keeps showing it.

### Internal

- Covers are fetched through the Bridge's cover endpoint with conditional requests, so a cover that has not changed costs a few milliseconds and downloads nothing. At most two covers are fetched at a time, only while the app is in the foreground, and never during background sync.
- Cover state lives in a small file next to the images rather than in the app's database, so a cover can never interfere with the local catalogue or its migrations.

## [1.2.2] — 2026-09-09

**No new Bridge version is required.**

### Fixed

- The app still would not open after 1.2.1. That release fixed one way the local database could get stuck at startup, but not the one this device was actually in, so the screen and the failure were identical. This build removes the cause rather than one of its shapes: on any device that already has the app installed, the database upgrade step no longer re-runs work it cannot prove was left undone, which is what was failing. Your catalogue, your pairing and your unsent changes stay where they are, and there is still no need to clear the app's data or reinstall it.

### Internal

- The startup failure screen reported `code: null, classification: unknown` on the device, which is all the redacted diagnostic can say for a native SQLite error whose message carries no recognised token. The cause was found instead by replaying the real migration files through the migration engine's own selection rule against real SQLite, across eight different device states.
- Two of those states still failed under 1.2.1, and one of them matched the device: a ledger whose newest entry sits at migration 0010, which re-runs migration 0011 and is rejected. 1.2.1 assumed ledger position identified the migration it recorded; that is false on any device that ever skipped a migration, because later entries were appended after the gap.
- The migration engine is now a fresh-install bootstrapper only. An installed device converges through the idempotent repair steps alone, which is already how devices with a skipped migration have been repaired for several releases. A new test holds the contract that makes this safe: every column a migration adds must have a repair twin, and every table it creates must be in the required-schema set.
- That contract surfaced an unrelated, latent defect: the migration engine executes only the first statement of each chunk and silently discards the rest, so the later statements in migrations 0003, 0004 and 0009 have never run on any device. The repair twins are why nothing broke, and the new test proves that is by construction rather than by luck.

## [1.2.1] — 2026-09-09

**No new Bridge version is required.**

### Fixed

- The app would not open at all after updating to 1.2.0. It stopped on "No pudimos iniciar la app" on every single launch, on any device that already had a previous version installed — a fresh install was unaffected, which is why it was not caught before publishing. Installing this build repairs it in place: your catalogue, your pairing and your unsent changes are all still there, and there is no need to clear the app's data or reinstall it.

### Internal

- The startup step that repairs the local database's migration ledger no longer rewrites entries for migrations the device has already applied. Rewriting them made the migration engine re-run work already done, SQLite refused it, and that refusal is what stopped startup. The step now only corrects an entry that is provably wrong, and never drags a correct one backwards.
- The test that covered that repair step mocked the migration engine away and only asserted the SQL statement the step emitted, so it passed throughout while the app was unbootable. It is replaced by one that replays the real migration files through the engine's own selection rule.

## [1.2.0] — 2026-09-09

**No new Bridge version is required.** This release works against every Bridge that 1.1.0 worked against. It fills in fields the Bridge already had columns for and adds nothing new to the wire, so an older Bridge sees exactly the shape it saw before.

### Added

- Settings now tells you something the app could never say before: how many of your changes were permanently rejected by the Bridge or gave up after losing repeated conflicts — each of those is an edit of yours that is gone — along with how many are stuck part-way through syncing and how long the oldest unsent change has been waiting.
- The pending-changes count in Settings now says whether it is your whole queue or only the first two hundred. It was always capped at two hundred and never said so, so a backlog of thousands looked like a backlog of two hundred.

### Fixed

- The diagnostic records the app sends when a background sync misbehaves used to arrive almost empty. Which sync attempt a record described, how far that attempt got, how long it ran, and what kind of error ended it were blank in every record ever sent — not sometimes, always. They now carry real values, which is the difference between a report that names the failure and one that only says a failure happened.
- The app could send the same diagnostic record twice and count both as delivered, because a failure to clear the record from the device afterwards was silently ignored. A record is now only counted as delivered once it is confirmed cleared, and a clearing failure is counted and reported instead of disappearing.
- When the Bridge rejects a record as malformed the app destroys it, and that was previously indistinguishable from a record still waiting for a reachable Bridge — both simply left the count unchanged. Destroyed records are now counted separately from waiting ones.
- Where the app cannot honestly say which stage a sync attempt reached, it now reports nothing instead of the closest-looking guess. A guess there would have described a local database problem as a network problem, which are the two things this reporting exists to tell apart.

### Internal

- Eight additive, nullable columns (migration 0013) carry the new counters. They are folded into the single bookkeeping write each sync cycle already performed rather than opening a second transaction, and reverting to an older APK leaves them unread rather than stranding anything.
- The counters are read with a query that never touches the shared write door, because putting instrumentation on the same lock it is meant to report on is how a measuring device becomes the fault it measures.
- The stage and error vocabularies the Bridge validates are now enforced by the type system at the point of writing, so a value it would reject cannot be produced. Such a value returns a rejection, and a rejected record is destroyed on the device.

## [1.1.0] — 2026-09-08

**No new Bridge version is required.** This release works against every Bridge that 1.0.1 worked against. The diagnostic records it now keeps are offered to a Bridge endpoint that older versions do not have; those Bridges decline them harmlessly and the app holds the records until a Bridge that accepts them is reachable.

### Added

- When a background sync fails, the app now keeps its record of what went wrong on the device and hands it to the Bridge the next time one is reachable, instead of discarding it the moment the failing attempt ends. Previously a phone that spent a day away from its Bridge delivered one such record and destroyed roughly ninety-five others — including the one signal that says whether Android let the background job run at all, which is exactly the evidence that was missing every time background sync misbehaved and nobody could say why.
- Kept records are capped at one hundred, oldest discarded first, so a long stretch offline cannot grow them without bound. Sending them is deliberately given up on quickly when the Bridge is unreachable, so a device that cannot connect never spends its sync window retrying diagnostics instead of syncing your catalogue.
- The diagnostics switch in Settings governs this completely: with it turned off nothing is recorded and nothing accumulates on the device.

### Fixed

- A rate-limit or slow-down response from the Bridge could previously be misread as an instruction to retry immediately, because of a quirk in how the phone interpreted a malformed delay. Delays are now read strictly, and an unreadable one is ignored rather than treated as "retry now".

### Internal

- Diagnostic records are stored in the existing separate telemetry database, written on their own connection, so recording a sync failure can never queue behind the very database contention it is reporting on.
- Delivery is attempted from the single point every sync trigger already passes through, so a reconnect, a foreground refresh, or a background cycle all drain the backlog without any new scheduler.
- A failed delivery can never fail the sync cycle that carried it, and cannot reach the code path that returns pending catalogue changes to the queue.
- Only a Bridge response that rejects the record's own contents discards it; an unreachable or unavailable Bridge always preserves it.

## [1.0.1] — 2026-09-05

**Nothing changed for you.** The APK in this release behaves exactly like 1.0.0 — only the pipeline that builds it changed. If you already have 1.0.0 installed there is no reason to update, and the two differ only in build number.

### Internal

- The release workflow pins every GitHub Action it uses to a full commit SHA instead of a moving tag, so the job that holds the signing token and the publish permission cannot silently begin running different code.
- Write permission is no longer granted across the whole workflow; only the job that publishes the release holds it, and the checks that run before it are read-only.
- Dependency installation on the runner passes `--ignore-scripts`, so no package lifecycle script can execute there regardless of what the environment says.
- The EAS CLI is pinned to the exact version that built 1.0.0 rather than tracking `@latest`, so a release can no longer change behaviour without this repository changing.

## [1.0.0] — 2026-09-04

First published release. The app has existed for a while; this is the first build anyone can download rather than compile. The entries below are what changed most recently — for everything before them, the app is what the README describes: an Android client that keeps a local anime catalogue in SQLite and syncs it against an Autoreas Bridge on your network.

Install the APK below and allow installation from unknown sources. Verify it against `SHA256SUMS-android.txt` if you care to.

### Added

- **Sync now carries the Bridge's version token for each anime.** Until now the app had no way to learn the token it needed to send back, so an edit made on the phone silently overwrote whatever the desktop had done in the meantime. Concurrent edits on both sides are now detected and reconciled per record instead of one side winning by accident.

### Fixed

- **Background sync runs every 15 minutes instead of every 15 hours.** The interval shipped as 15 hours, which meant the catalogue on the phone could sit most of a day behind the Bridge. Every request a cycle makes is now bounded as well, so a Bridge that stops answering can no longer hold a sync cycle open indefinitely.
- **Opening Settings no longer drops a connected Bridge into local mode.** Entering the screen reported "Bridge configurado en modo local" and going back to the list showed "Catálogo local listo", with only a manual sync restoring the real status until the next visit did it again. The connection status now waits for the Bridge configuration to actually answer instead of reading an unanswered query as "no Bridge is paired".
- **Refreshing right after a screen opens no longer reports a sync that transferred nothing.** A refresh requested before the configuration query answered took the "not configured" path, erased the shared connection status and completed with zero records synced.
- **Records the phone had never seen are no longer discarded.** An update arriving from the Bridge for an anime absent from the local catalogue was dropped instead of being inserted.
- **A local database whose schema does not match the app is repaired instead of skipped.** The migrator silently passed over schemas it could not reconcile, and background sync now refuses outright to run against a database whose schema stamp does not tell the truth.
- **A sync that cannot reach the local database gives up instead of waiting forever.** The write path is now bounded by a deadline that expires rather than granting access late.

### Changed

- **The project is licensed under Apache-2.0.**
- **The README is now a project front door** — what the app is, how to run it, and where the rest of the documentation lives.

### Internal

- Core sync behaviour is covered by a suite that runs against a real database rather than a mocked one.
- The deprecated dlinter preset and its sonarjs rules were removed.
- Oversized sync helpers were split back under the file-size ceiling.
- The MCP bridge server path resolves portably instead of pointing at one developer's machine.
