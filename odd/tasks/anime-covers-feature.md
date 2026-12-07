# Anime covers feature

Objective: covers never disappear while the Bridge is disconnected; covers become their own feature with one owner, per `docs/adr/010-anime-covers-feature-and-single-owner.md`, and the previous implementation is deleted in full.
Branch: `feat/anime-covers-feature` (from `main` at `8724875`). Delivery: `ask-on-risk`; local merge by the user. Runner: Jest (`npx jest <path>`); gate `npx lefthook run pre-commit`.

## Specs

ADR 010 is part of this specification: its Decision sections 1-6 and its Acceptance list are binding for every task.

- S1 (L1): "es sobre las portadas en mobile, con bridge desconectado y durante un uso normal, volvieron a desaparecer"
  With the Bridge unreachable, covers that were on screen stay on screen and on disk through normal use (opening the app, leaving and returning, failed sync cycles, a dropped WebSocket). Standing owner rule (2026-11-02): "si no se puede conectar con Bridge, pues no haga ninguna operación. Solo cuando ya tenga la lista de Bridge, entonces haces la operación."
- S2 (L2): "¿por qué estamos haciendo restauración de portadas en modo offline?"
  Without a Bridge answer the app only reads and shows: no manifest write, no file move, no file delete, no inbox adoption to disk.
- S3 (L3): "¿Por qué tienes que volver a leer cada vez que vuelves a levantar la app desde el modo background? Es que no tiene sentido."
  The manifest is read to show covers once, when the app starts. Not on return to foreground, not at the start of a refresh, not after an unanswered pass.
- S4 (L5): "no me puedes borrar las portadas. Obviamente las portadas tienen que quedarse."
  Assumption (stated to the owner, not contradicted): this keeps the native background cover download. An anime that arrived in the background opens with its cover without the Bridge: the load shows inbox covers read-only; they are folded into `covers/` during an answered refresh. The native module is not changed.
- S5 (L5): "no estoy viendo es cómo estás encajando esto con la arquitectura del proyecto"
  The structure is the one in ADR 010 sections 2-5: feature `src/features/anime-covers/`, load and refresh use cases, pure rules, ports, one publish point, load states `not_loaded | loaded | unavailable`, refresh triggered by sync's published `SyncBridgeContact` with `reached: true` and by manual refresh; `src/features/sync` neither imports nor calls the covers feature.
- S6 (L6): "no quiero legacies"
  ADR 010 section 6: `src/features/sync/cover-sweep/`, `triggerCoverSweep` and its call sites, the hydrate in `use-foreground-resync.ts`, `src/infrastructure/store/cover-uri-store/`, and every test, type, constant and dependency member that only served them are deleted. No compatibility layer, re-export or flag. The on-disk manifest format is unchanged.
- S7 (ADR 010 rule 4): a Bridge error (5xx, 429) is not an answer; only a pass the Bridge answered to the end may delete a file.
- S8 (ADR 010 section 4): a failed manifest read is `unavailable`, touches nothing, keeps what is on screen, and is recorded through the existing diagnostics.

## Tasks

- [ ] T1 S1-S3, S5, S7, S8 — delegated (writer trigger: context backstop; parent context is past the long-session mark after the investigation). Build `src/features/anime-covers/` and the `cover-files` read result (read / missing / failed), with tests. Additive: nothing wired, nothing deleted.
- [ ] T2 S1-S6 — delegated (same trigger; depends on T1). Switch the cards and the triggers to the new feature, delete the previous implementation and its tests, update docs that describe the cover pipeline.
- [ ] T3 — independent verifier over the whole feature (Risk: item 1, the change decides when stored cover files are deleted), then `npx lefthook run pre-commit` and `npx -y react-doctor@latest . --verbose --diff`.
- [ ] T4 S1 — device check on a lab build: use the app without the Bridge, leaving and returning; covers stay on screen and on disk. Needs the tablet.

Forecast: well over 400 authored changed lines (about 1,400 lines of implementation and about 5,000 lines of tests are replaced). Slices: T1 and T2 are separate commits.

## Log

- L1 (2026-12-06, user, original request): "[Image #1], necesito reportar un bug que regresó, es sobre las portadas en mobile, con bridge desconectado y durante un uso normal, volvieron a desaparecer, debugea y diagnostica"
- L2 (2026-12-06, user): "Yo te pregunto una cosa, ¿por qué estamos haciendo restauración de portadas en modo offline? ¿No te parece que eso es simplemente complicarse la vida por el hecho de complicarse?"
- L3 (2026-12-06, user): "De nuevo, vuelvo a preguntar, ¿por qué no seguimos complicando la existencia? ¿Por qué tienes que volver a leer cada vez que vuelves a levantar la app desde el modo background? Es que no tiene sentido."
- L4 (2026-12-06, user): asked for an explorer to map every branch, then for an architecture-level investigation ("son demasiadas bifurcaciones"). Findings: only `6de9ec8` was a design; later commits each added a path; four publish sites; display mixed with mutation; five of seven sync reasons start a sweep; a failed read is indistinguishable from an empty manifest.
- L5 (2026-12-06, user): "O sea, no me puedes borrar las portadas. Obviamente las portadas tienen que quedarse. Lo que sí yo no estoy viendo es cómo estás encajando esto con la arquitectura del proyecto, porque eso que me estás mostrando no es una arquitectura de software."
- L6 (2026-12-06, user): "Ok, escribe eso. Lo único que quiero dejar antes de aprobar es que no quiero legacies." ADR 010 written. Approved by the user the same day ("ok", confirmed: "un ok es un ok").
- L8 (2026-12-06): T1 built by the delegated writer, uncommitted until T2 lands with it (the pure rules exist twice until the old folder is deleted). Parent spot check: `npx jest tests/features/anime-covers tests/infrastructure/cover-files` — 8 suites, 114 tests passed; changes stayed inside the T1 surface. Writer additions accepted: a pass with zero active animes is not clean; a pass cut off with nothing learned writes nothing; the newest inbox pair wins; an entry whose file is missing is not shown.
- L9 (2026-12-06, parent decision): a `failed` manifest read must not block covers forever. Refresh continues with an empty base; only a clean pass writes and publishes, and that pass deletes no file. S8's record is a `console.warn('[anime-covers]', ...)`: no existing JS diagnostics channel fits (the diagnostics outbox only carries kinds the Bridge accepts), so a durable record needs a Bridge contract change and is out of scope.
- L10 (2026-12-06): `sourceKey` becomes required in the manifest schema: `v1.3.0`, the first release with covers, already contains `977364a`.
- L7 (2026-12-06): root cause of the manifest reading as empty on the device is not proven (release build not debuggable, no record of the failure). S8 adds the record.
