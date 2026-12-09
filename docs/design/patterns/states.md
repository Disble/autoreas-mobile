# Loading, empty and error states

**Answer:** the startup boundary renders three blocking screens (loading, SQLite unavailable,
failure/recovery) and the loading one gains a slow-start notice after 8 s. Inside the app there
is one list empty state, one shared sync-status model rendered as a bar button with its own
sheet, a gated list alert and a settings card, and two feedback styles for failed actions (danger toast, inline danger alert). It has
**no skeleton component, no `ActivityIndicator`, no React error boundary and no first-load
spinner** for the anime list. Each row below is the real component and the real trigger.

> Back to the [design system README](../README.md) · [Primitives](../components/heroui-native.md) ·
> [AppText](../components/app-text.md).

## Blocking states (before any route renders)

| State | Trigger | Real component | Citation |
| --- | --- | --- | --- |
| Loading placeholder | `rootContent` suspends while the local database prepares | `StartupBoundaryLoading` | `src/features/startup/ui/StartupBoundary/startup-boundary.helpers.ts:414` |
| "Taking longer than expected" | 8 s soft deadline after fonts and the SQLite provider are ready and startup is still not ready | same component, `isTakingLongerThanExpected` | `src/features/startup/ui/StartupBoundary/use-startup-slow-notice.ts:32`, `src/features/startup/startup.constants.ts:63` |
| SQLite unavailable | `!hasSQLiteProvider` resolves the screen as `sqlite-unavailable` | `SQLiteUnavailableScreen` | `src/features/startup/ui/StartupBoundary/startup-boundary.helpers.ts:257` → `:304` |
| Startup failure / recovery | a `startupFailure` exists; recovery presentation attached when available, generic card otherwise | `StartupBoundaryFallback` | `src/features/startup/ui/StartupBoundary/startup-boundary.helpers.ts:309` |

The loading card is `Card` + `Card.Body` + `Spinner` + `Typography.Heading`/`Paragraph`, and
the slow notice is a third paragraph inside the same card
(`src/features/startup/ui/StartupBoundary/StartupBoundaryLoading.tsx:16`). The failure card
stacks `Alert status="danger"` for the diagnosis, `Alert status="warning"` for the recovery
hint, and only the actions the recovery layer authorised
(`src/features/startup/ui/StartupBoundary/StartupBoundaryFallback.tsx:19`).

## In-flow states

| State | Trigger | Real component | Citation |
| --- | --- | --- | --- |
| Empty anime list | `animes.length === 0` | `AnimeEmptyState` | `src/features/animes/ui/AnimeListScreen/use-anime-list-screen.ts:91` → `src/features/animes/ui/AnimeListScreen/AnimeListScreenContent.tsx:40` |
| Sync status (bar) | `deriveVisibleSyncStatus(facts, now)`; its `kind` picks the glyph | `SyncStatusButton` (dot or icon) opening `SyncStatusSheet` | `src/features/animes/ui/SyncStatusControl/sync-status-control.constants.ts`, `SyncStatusSheet.tsx` |
| Sync alert (list) | `kind` is `rejected`, or `stale` (backlog past 72 h) | `SyncStatusAlert` inside the list column | `src/features/animes/ui/SyncStatusControl/sync-status-control.helpers.ts` → `src/features/animes/ui/AnimeListScreen/AnimeListScreenListHead.tsx` |
| Sync status (settings) | the same shared status, plus icon, meta line and one action | `SettingsStatusCard` | `src/features/settings/ui/SettingsScreen/settings-sync-status.helpers.ts:99` → `src/features/settings/ui/SettingsScreen/SettingsStatusCard.tsx:44` |
| Background sync issue | one entry per issue in the background status | coloured row inside `SettingsBackgroundCard` (not an `Alert`) | `src/features/settings/ui/SettingsScreen/SettingsBackgroundCard.tsx:17` |
| Folder hint / folder lost | folder banner kind `hint` / `lost` | `AnimeFolderBanner` (`Alert status="accent"` / `status="danger"`) | `src/features/anime-folders/ui/AnimeFolderBanner/AnimeFolderBanner.tsx:41`, `:23` |

The sync status is the one deliberately shared pattern: tone `success` for "up to date",
`accent` while syncing, `default` while waiting or offline, `warning` only for a backlog stale
for the configured number of hours, `danger` only when the Bridge answered and rejected the
sync (`src/features/sync/sync-visible-status.helpers.ts:228`, `:241`, `:251`, and the ladder
note at `:216`).

**Sync health is reported in the bar.** The 44 pt sync button draws a dot in the state's color —
green up to date, blue syncing or queued, amber waiting for the PC, red rejected — or an icon when
no sync can run (offline, unpaired); the dot breathes while syncing and stays still under reduce
motion. It opens the "Sincronización" sheet: the state once, the title as a second line only when it
differs from the chip, the description, and full-width actions split equally. That sheet is the one
sheet that narrates sync. Everyday states never take room above the list; only a rejected send and
a backlog stale past 72 h raise an `Alert` there, inside the list column. The rule otherwise
stands: no card and no other sheet carries its own sync state. Season mode is not
an exception — a season rating is queued exactly like any other anime mutation, and the note sheet
(`src/features/animes/ui/SeasonRatingSheet/SeasonRatingSheet.tsx`) draws no pending, failed or
confirmed copy of its own. Its whole copy set is the heading, the options, the comparison and
`Guardar` (`src/features/animes/ui/SeasonRatingSheet/season-rating-sheet.constants.ts:9`). What a
per-note status block used to say — `Pendiente de sync`, `Requiere reparación`,
`Bridge confirmó esta nota` — is now the sync button's job, and nowhere else's.

**The card follows the same rule.** Its note segment used to render `Pendiente n/6` for a pending
or failed local intent, which was the last per-card sync state in the app. It is gone: the segment
now shows `Nota n/6` or `Sin nota`, taking the newest local choice over the bridge value, because the
note is a value of the anime and its sync health belongs to the sync button in the bar
(`src/features/animes/ui/AnimeCard/anime-card.helpers.ts:139`-`:149`).

## Feedback for a failed action

| Style | Used for | Citation |
| --- | --- | --- |
| `toast.show({ variant: 'danger' })` | a chapter mutation that threw, a pairing attempt that failed | `src/features/animes/ui/AnimeListScreen/anime-list-screen-callback.helpers.ts:66`, `src/features/setup/ui/SetupScreen/use-setup-screen.ts:85` |
| Inline `Alert status="danger"` | a screen-level action error that stays on screen | `src/features/setup/ui/SetupScreen/SetupScreen.tsx:83`, `src/features/settings/ui/SettingsScreen/SettingsScreen.tsx:24` |

Both are list- or screen-level. A sheet renders neither, and the rating sheet is the case that
proves it: it has no alert to put a failure in, and `submitSeasonRatingIntent` rethrows
(`src/features/animes/use-season-rating-intent.ts:26` →
`src/features/animes/ui/AnimeListScreen/use-anime-list-screen.ts:290`) without passing through the
chapter mutation runner that raises the danger toast. Stated plainly because it is a gap, not a
pattern: a failed note write is currently narrated nowhere.

## Decisions (blocking dialogs)

Both dialogs render no trigger and treat every close route — close button, overlay or drag —
as the non-committal answer, so a gesture can never be read as consent:

- destructive reset: `src/features/startup/ui/StartupBoundary/StartupDatabaseResetDialog.tsx:78`;
- battery exemption allow/dismiss:
  `src/features/battery-exemption/ui/BatteryExemptionPrompt/BatteryExemptionPrompt.tsx:47`.

- update offer (`src/features/app-update/ui/AppUpdatePrompt/AppUpdatePrompt.tsx`): same close
  rule, with dragging turned off because its release notes scroll.

Every dialog renders its title and close button through `DialogHeader`
(`src/components/dialog-header.tsx`): one row, title first, close button at the top end. A bare
`Dialog.Close` above the title takes a row of its own and pushes the title down (reported on device
2026-12-09), so no dialog places it that way.

## Update progress (inside the update dialog)

While an update runs, the dialog replaces the release notes with one block on `bg-surface-secondary`:
the step name in `text-base font-semibold`, then either the percentage with a bar (`bg-default`
track, `bg-accent` fill) when the download reports a total, or a `Spinner` for a step with no
measurable progress (verifying, waiting for sync, installing), then "Paso n de 3" and one line that
says what to expect. A missing permission and a failed update are an inline `Alert` (`warning`,
`danger`) in the same place. This block exists only in this dialog; it is not a general progress
component. Release notes render a Markdown subset (headings, bullets, bold, code, link text) and a
heading is `text-sm`, never larger than the dialog title (`text-lg`). Not observed on a device yet.

## What this app does not have

Verified absent from `src/`, stated so nobody infers a pattern that is not there:

- **No skeleton or shimmer component** (no match for `skeleton`); loading is a `Spinner` plus copy.
- **No `ActivityIndicator`** — `Spinner` is the only indeterminate indicator.
- **No React error boundary** (no `ErrorBoundary`, no `componentDidCatch`). Failure containment
  is the startup boundary only; a render error past startup is unhandled by this design.
- **No first-load spinner for the anime list.** `AnimeListScreenContent` branches on `isEmpty`
  or renders the `FlatList`; the only progress affordance is the `RefreshControl` built at
  `src/features/animes/ui/AnimeListScreen/anime-list-screen.helpers.ts:242`.
- **No retry inside the empty state.** `AnimeEmptyStateView` renders an icon, a message and a
  hint, and no action at all (`src/features/animes/ui/AnimeEmptyState/AnimeEmptyState.tsx:17`).
- **No dedicated offline screen.** Being offline changes sync-status copy and toast copy; it
  never replaces a screen.
- **No sync alert inside the note or state sheet.** Neither renders `Alert`; the note sheet's own
  status block was removed. The only sheet that describes sync is `SyncStatusSheet`, opened from
  the bar. No per-card sync state remains.
- **No "Cerrar" button on a sheet.** Every sheet closes by tapping the overlay or swiping down.

## Evidence boundary

Everything above is read from the cited lines. No rendering, contrast, animation, device or
assistive-technology claim is made. Where a state depends on runtime facts, this page names the
pure function that decides it — not what a device will show.
