# ADR 010: Anime Covers as a Feature with a Single Owner

## Status

**Accepted 2026-12-06** by the maintainer. Implementation is tracked as ODD feature `anime-covers-feature` (`odd/tasks/anime-covers-feature.md`).

Applies ADR 001 (feature slices), ADR 006 (offline-first boot) and ADR 008 decision 3 (one writer per store) to anime covers, which never had them applied.

## Decision in one paragraph

Covers become their own feature, `src/features/anime-covers/`. It has one use case that only reads and shows (load), one that only changes disk and only after the Bridge answered (refresh), and one place that decides what the cards show. Sync stops knowing covers exist. The current implementation is deleted in full: no code path, test, type or constant of it survives.

## Context

On 2026-12-05, on release 2.8.1, every anime card fell back to the placeholder while the Bridge was disconnected. The same symptom was reported on 2026-11-02 and patched in 2.7.1 (`26d1fed`). The cover code did not change between the two reports: the patch guarded one branch and the others stayed open.

Why the branches exist (history in commits `6de9ec8` to `26d1fed`): only the first commit was a design. Each later one answered a single device report by adding a path.

| Structural defect | Evidence |
| --- | --- |
| Covers are not a feature | Logic in `src/features/sync/cover-sweep/`, state in `src/infrastructure/store/cover-uri-store/`, triggers inside the sync cycle |
| No single owner of what is shown | Four publish sites replace the whole map, each from its own disk read (`cover-sweep.helpers.ts:199,402,408,434`) |
| Display mixed with mutation | `hydrateCoverUrisUnlocked` reads, adopts, repairs, writes and publishes; every trigger reuses it |
| Triggers inherited from sync | `triggerCoverSweep` sits on three exits of the sync cycle, the failure exit included; five of seven sync reasons start a sweep, and a WebSocket drop became one by accident (`ebecfd4`) |
| Failure hidden as emptiness | `readCoverManifest` returns an empty manifest for a missing, unreadable or invalid file |
| Two writers without a stated owner | JS sweep and native prefetch; the inbox and its adoption code exist to keep them apart |

The exact reason the manifest read as empty on the device is **not proven**. The release build is not debuggable and the failure leaves no record. This ADR makes that failure harmless and makes it leave a record.

## Decision

### 1. Rules the feature holds

1. Without a Bridge answer the app only reads and shows. It does not write, move or delete anything.
2. A cover that is on screen is never replaced by nothing unless a Bridge answer said so.
3. "Could not read" is a different result from "there are no covers", at every layer.
4. A Bridge error (5xx, 429) is not an answer. Only a pass the Bridge answered to the end may delete a file.

### 2. Structure

```
src/app                        composes routes only (unchanged)
   |
src/features/animes/ui         the card receives a cover; it does not know its source
   |
src/features/anime-covers      public entry: index.ts
   |- use-anime-covers.ts      hook: cover per anime, plus the load state
   |- use cases                load (read-only) / refresh (needs a Bridge answer)
   |- pure rules               what to show, what to ask for, what may be deleted
   |- ports (types)            cover storage / cover source / background inbox
   |
src/infrastructure             implements the ports; takes no business decision
   |- cover-files              disk: returns read / missing / failed
   |- api (BridgeClient)       the Bridge (exists)
modules/sync-engine            native: writes only its own inbox
```

The feature is created with `npm run generate:feature anime-covers` and follows the colocation rules of ADR 001 and the hook order of ADR 002.

### 3. Owners (ADR 008 decision 3)

| Store | Single writer | When |
| --- | --- | --- |
| `covers/` (manifest and images) | the refresh use case | only inside a pass the Bridge answered |
| What the cards show | the feature's one publish point | after load, and after an answered refresh |
| `covers-inbox/` | the native engine | after a background cycle that reached the Bridge |

The app reads the inbox to show covers and folds it into `covers/` during a refresh. Native never writes `covers/`; JS never writes the inbox except to remove a pair it has folded in.

### 4. Explicit states

The load result is `not_loaded`, `loaded` or `unavailable`, the pattern the anime list and the Bridge config already use (`native-runtime.helpers.ts`, `resolveSyncPrerequisites`). A failed read is `unavailable`: nothing on disk is touched, what is on screen stays, and the failure is recorded through the existing diagnostics.

### 5. Triggers

| Use case | Runs |
| --- | --- |
| Load | once, when the app starts. Never on return to foreground |
| Refresh | when sync publishes a new Bridge contact with `reached: true` (`SyncBridgeContact`, ADR 009 R-9), and on a manual refresh |

The feature subscribes to that published contact. Sync does not import or call the covers feature, so a new sync reason is never a cover trigger. A failed cycle and a dropped connection start nothing.

### 6. No legacy

The maintainer's condition for approval. The replacement is complete in the same delivery:

- Deleted in full: `src/features/sync/cover-sweep/`, the three `triggerCoverSweep` call sites and the function, the cover hydrate in `use-foreground-resync.ts`, `src/infrastructure/store/cover-uri-store/`, and every test, type, constant and dependency member that only served them.
- No compatibility layer, no re-export of old names, no flag choosing between old and new.
- `readCoverManifest`'s empty-on-failure behaviour is removed, not wrapped.
- The on-disk manifest keeps its current format, so covers already on a device are read as they are and nothing is migrated.
- The optional `sourceKey` (an allowance for manifests written before `977364a`) is removed only if no released build wrote such a manifest; that is checked against the release history before the schema changes.

## Consequences

**Kept**

- Covers show without the Bridge.
- An anime that arrived in the background opens with its cover, Bridge or not.
- A manual refresh revalidates every cover; a cover changed on the Bridge lands seconds after sync.

**Changed**

- A cover whose file is missing shows the placeholder until the next answered refresh asks for it again. Today the manifest is rewritten offline to say so.
- The tests are rewritten around the pure rules. The current suites pin branches this ADR deletes.

**Risk**

- The change touches the deletion of stored files, so it gets an independent verification before delivery and a device check on a lab build: use the app without the Bridge, leaving and returning, and confirm covers stay on screen and on disk.

## Acceptance

- [ ] With the Bridge unreachable, no file under `covers/` or `covers-inbox/` is written, moved or deleted.
- [ ] An unreadable or invalid manifest leaves the covers on screen and on disk, and is recorded.
- [ ] A Bridge 5xx during a refresh deletes nothing.
- [ ] A failed sync cycle and a WebSocket drop start no cover work.
- [ ] `src/features/sync` has no import of, and no call into, the covers feature.
- [ ] No symbol, file or test of the previous implementation remains.

## References

- ADR 001, 002, 006, 008, 009.
- `26d1fed` — the 2.7.1 patch this ADR replaces.
