import type { SQLiteDatabase } from 'expo-sqlite';
import type { BridgeAnimeCoverResult, BridgeClient } from '../../infrastructure/api';
import type {
  CoverInboxEntry,
  CoverManifest,
  CoverManifestEntry,
  CoverManifestReadResult,
} from '../../infrastructure/cover-files';
import type { BridgeConfig } from '../../infrastructure/db/schema';
import type { SyncBridgeContact } from '../sync';

/** Whether the covers have been read from disk yet, and whether that read could be used. */
export type AnimeCoversLoadStatus = 'not_loaded' | 'loaded' | 'unavailable';

/** What the cards show: the load status and the local `file://` URI of each anime's cover. */
export interface AnimeCoversState {
  readonly status: AnimeCoversLoadStatus;
  readonly coverUriByAnimeId: Readonly<Record<string, string>>;
}

/**
 * What the one publish function accepts. `loaded` replaces the whole map; `unavailable` changes the
 * status only and leaves the map exactly as it is, so a failed read never blanks the screen.
 */
export type AnimeCoversUpdate =
  | { readonly status: 'loaded'; readonly coverUriByAnimeId: Readonly<Record<string, string>> }
  | { readonly status: 'unavailable' };

/** Disk access for `covers/`: the manifest, the images and their URIs. */
export interface CoverStoragePort {
  readonly readManifest: () => Promise<CoverManifestReadResult>;
  readonly writeManifest: (manifest: CoverManifest) => Promise<void>;
  readonly writeImage: (fileName: string, bytes: Uint8Array) => Promise<string>;
  readonly deleteFile: (fileName: string) => Promise<void>;
  readonly listFileNames: () => Promise<readonly string[]>;
  readonly fileExists: (fileName: string) => Promise<boolean>;
  readonly fileUri: (fileName: string) => string;
}

/** The covers the native background sync downloaded: read-only listing, plus the only removals JS may make. */
export interface BackgroundInboxPort {
  readonly list: () => Promise<readonly CoverInboxEntry[]>;
  readonly imageUri: (imageFileName: string) => string;
  readonly adopt: (imageFileName: string, fileName: string) => Promise<boolean>;
  readonly discard: (entry: CoverInboxEntry) => Promise<void>;
  /** Removes the sidecars whose image is gone; called only after a clean pass. */
  readonly discardImageless: () => Promise<void>;
}

/** Where cover images come from: the Bridge. */
export type CoverSourcePort = Pick<BridgeClient, 'getAnimeCover'>;

/** One active anime and the normalized `portada` its cover entry must be resolved against. */
export interface CoverActiveAnimeSource {
  readonly animeId: string;
  readonly sourceKey: string | null;
}

/** The app database facts a refresh needs: the Bridge connection and the active animes. */
export interface CoverConfigPort {
  readonly getBridgeConfigSnapshot: (rawDb: SQLiteDatabase) => Promise<BridgeConfig | null>;
  readonly readActiveAnimeCoverSources: (
    rawDb: SQLiteDatabase,
  ) => Promise<readonly CoverActiveAnimeSource[]>;
}

/** Clock seam for the timing decisions of a pass. */
export interface AnimeCoversClock {
  readonly now: () => number;
}

/** Which part of the feature met the problem. */
export type AnimeCoversFailureStage = 'load' | 'refresh';

/** What failed: the manifest, the native inbox, the Bridge pass itself, or something unexpected. */
export type AnimeCoversFailureSource = 'manifest' | 'inbox' | 'pass' | 'unexpected';

/** One problem worth a record. `reason` is a short stable token; `error` is the underlying cause when there is one. */
export interface AnimeCoversFailure {
  readonly stage: AnimeCoversFailureStage;
  readonly source: AnimeCoversFailureSource;
  readonly reason: string;
  readonly error?: unknown;
}

/** Where failures are recorded (ADR 010 decision 4). */
export interface AnimeCoversFailureRecorder {
  readonly record: (failure: AnimeCoversFailure) => void;
}

/** Everything the use cases need from the outside world; tests inject fakes for every member. */
export interface AnimeCoversDependencies {
  readonly storage: CoverStoragePort;
  readonly inbox: BackgroundInboxPort;
  readonly source: CoverSourcePort;
  readonly config: CoverConfigPort;
  readonly clock: AnimeCoversClock;
  readonly failures: AnimeCoversFailureRecorder;
}

/** Outcome fed into `shouldStopCoverPass`: a classified Bridge answer, or an error thrown by the request. */
export type CoverPassOutcome =
  | BridgeAnimeCoverResult
  | { readonly kind: 'error'; readonly error: unknown };

/** How one pass over the Bridge ended; decides what may be persisted and deleted. */
export interface CoverPassEnd {
  /** The pass was cut off: a 401, an unreachable Bridge, a timeout, or an unexpected error. */
  readonly stopped: boolean;
  /** Covers the Bridge answered with a 5xx or 429, which is not an answer about the cover. */
  readonly transient: number;
}

/** Options of one refresh. `force` revalidates every active cover (manual refresh). */
export interface AnimeCoversRefreshOptions {
  readonly force?: boolean;
}

/** Counters of one refresh pass, plus how the refresh ended. */
export interface AnimeCoversRefreshSummary {
  readonly outcome: 'completed' | 'incomplete' | 'aborted' | 'skipped';
  readonly fetched: number;
  readonly notModified: number;
  readonly absent: number;
  readonly unknown: number;
  readonly transient: number;
  readonly stopped: boolean;
}

/** What `planCoverInboxFold` decided for the inbox pairs. */
export interface CoverInboxFoldPlan {
  /** Inbox covers the manifest has no file for: move the image in and add the entry. */
  readonly adopt: readonly {
    readonly inboxEntry: CoverInboxEntry;
    readonly fileName: string;
    readonly manifestEntry: CoverManifestEntry;
  }[];
  /** Pairs the app already has a file for (or an older pair of the same anime): droppable once the Bridge answered a whole pass. */
  readonly superseded: readonly CoverInboxEntry[];
}

/** Module-level state of the serialization lock. */
export interface AnimeCoversLockState {
  /** The refresh pass currently running or queued; unforced callers join it. */
  inFlightRefresh: Promise<AnimeCoversRefreshSummary> | null;
  /** Tail of the FIFO queue; always resolved. */
  exclusiveTail: Promise<void>;
}

/** Process-wide runtime state: whether the one load of this app process has started. */
export interface AnimeCoversRuntimeState {
  loadStarted: boolean;
}

/** Process-wide mark left by a manual sync: when it was requested, or `null` when none is pending. */
export interface AnimeCoversForceState {
  markedAt: number | null;
}

/** What to do about a sync connection snapshot's `bridgeContact`, and which contact counts as handled afterwards. */
export interface BridgeContactDecision {
  readonly handled: SyncBridgeContact | null;
  readonly refresh: boolean;
}

/** The inbox as read for one refresh: every pair listed, and what folding it would do (decided in memory, nothing moved yet). */
export interface PlannedInboxFold {
  readonly plan: CoverInboxFoldPlan;
  readonly listed: readonly CoverInboxEntry[];
}

/** What moving the planned inbox images at settle time achieved. */
export interface AdoptedInboxFold {
  /** Images moved into `covers/`: their sidecars are discarded after the manifest write. */
  readonly adopted: readonly CoverInboxEntry[];
  /** Pairs a pass answer replaced, or the plan called superseded: discarded only after a clean pass. */
  readonly superseded: readonly CoverInboxEntry[];
}
