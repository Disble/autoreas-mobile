import type { SQLiteDatabase } from 'expo-sqlite';
import type { BridgeAnimeCoverResult, BridgeConnection } from '../../infrastructure/api';
import { runWithConcurrency } from '../../infrastructure/async/run-with-concurrency.helpers';
import { buildCoverFileName } from '../../infrastructure/cover-files/cover-files.helpers';
import type { CoverManifest, CoverManifestEntry } from '../../infrastructure/cover-files';
import { resolveCoverEntry } from './anime-covers-entry.helpers';
import { adoptPlannedCovers } from './anime-covers-adopt.helpers';
import { planCoverInboxFold } from './anime-covers-fold.helpers';
import { getInFlightRefresh, runAnimeCoversExclusive, trackInFlightRefresh } from './anime-covers-lock.helpers';
import { publishAnimeCovers } from './anime-covers-publish.helpers';
import { selectCoverTargets } from './anime-covers-select.helpers';
import {
  decideSettlement,
  isCleanPass,
  listOrphanFileNames,
  planManifestToPersist,
  shouldStopCoverPass,
} from './anime-covers-settle.helpers';
import { buildShownCovers, dropMissingFiles } from './anime-covers-show.helpers';
import { findExistingFileNames } from './anime-covers-storage.helpers';
import { COVER_REFRESH_CONCURRENCY, NO_INBOX_FOLD } from './anime-covers.constants';
import { DEFAULT_ANIME_COVERS_DEPENDENCIES } from './anime-covers-dependencies.constants';
import type {
  AnimeCoversDependencies,
  AnimeCoversRefreshOptions,
  AnimeCoversRefreshSummary,
  CoverActiveAnimeSource,
  CoverPassEnd,
  PlannedInboxFold,
} from './anime-covers.types';

/** Running per-kind counters of one pass. */
type PassCounters = { -readonly [K in keyof Omit<AnimeCoversRefreshSummary, 'outcome' | 'stopped'>]: number };

/** A summary for a refresh that never asked the Bridge for anything. */
function buildEmptySummary(outcome: AnimeCoversRefreshSummary['outcome']): AnimeCoversRefreshSummary {
  return { outcome, fetched: 0, notModified: 0, absent: 0, unknown: 0, transient: 0, stopped: false };
}

/**
 * Reads the inbox and, unless the base manifest is unreadable, plans in memory which covers would be
 * folded, adding their entries to `entries` so those animes are not asked for. Nothing is moved: the
 * images only move at settle time, once the pass has proved something. Never throws; an unreadable
 * inbox only means nothing is planned or shown from it this time.
 */
async function planInboxFold(
  deps: AnimeCoversDependencies,
  entries: Record<string, CoverManifestEntry>,
  baseFailed: boolean,
): Promise<PlannedInboxFold> {
  try {
    const listed = await deps.inbox.list();
    const plan = baseFailed ? NO_INBOX_FOLD.plan : planCoverInboxFold(entries, listed);

    for (const adoption of plan.adopt) {
      entries[adoption.inboxEntry.animeId] = adoption.manifestEntry;
    }

    return { plan, listed };
  } catch (error) {
    deps.failures.record({ stage: 'refresh', source: 'inbox', reason: 'inbox_unreadable', error });

    return NO_INBOX_FOLD;
  }
}

/** Asks the Bridge for one cover; a stop-worthy outcome becomes the `'stop'` sentinel instead of a result or an error. */
async function fetchCoverOrStop(
  deps: AnimeCoversDependencies,
  connection: BridgeConnection,
  animeId: string,
  previous: CoverManifestEntry | null,
): Promise<BridgeAnimeCoverResult | 'stop'> {
  try {
    const result = await deps.source.getAnimeCover(connection, animeId, {
      ifNoneMatch: previous?.fileName ? previous.etag : null,
    });

    return shouldStopCoverPass(result) ? 'stop' : result;
  } catch (error) {
    if (shouldStopCoverPass({ kind: 'error', error })) {
      return 'stop';
    }

    throw error;
  }
}

/**
 * Writes the JPEG of an `image` answer and returns the name the entry should carry; every other
 * answer keeps the previous name. Nothing is deleted here: the only deletion path is the clean-pass
 * cleanup, strictly after the manifest write.
 */
async function applyCoverFileChange(
  deps: AnimeCoversDependencies,
  animeId: string,
  previous: CoverManifestEntry | null,
  result: BridgeAnimeCoverResult,
): Promise<string | null> {
  if (result.kind !== 'image') {
    return previous?.fileName ?? null;
  }

  const fileName = buildCoverFileName(animeId, result.etag, String(deps.clock.now()));

  await deps.storage.writeImage(fileName, result.bytes);

  return fileName;
}

/** Increments the counter matching one answer's kind. */
function bumpCounters(counters: PassCounters, kind: BridgeAnimeCoverResult['kind']): void {
  if (kind === 'image') {
    counters.fetched += 1;
  } else if (kind === 'not_modified') {
    counters.notModified += 1;
  } else if (kind === 'absent' || kind === 'unknown' || kind === 'transient') {
    counters[kind] += 1;
  }
}

/** Builds the per-anime worker: ask (or stop), apply the file change, fold the answer into `entries`, count it. */
function buildWorker(
  deps: AnimeCoversDependencies,
  connection: BridgeConnection,
  entries: Record<string, CoverManifestEntry>,
  counters: PassCounters,
  sourceByAnimeId: ReadonlyMap<string, string | null>,
) {
  return async (animeId: string): Promise<'continue' | 'stop'> => {
    const previous = entries[animeId] ?? null;
    const result = await fetchCoverOrStop(deps, connection, animeId, previous);

    if (result === 'stop') {
      return 'stop';
    }

    const fileName = await applyCoverFileChange(deps, animeId, previous, result);

    entries[animeId] = resolveCoverEntry(
      previous,
      result,
      deps.clock.now(),
      fileName,
      sourceByAnimeId.get(animeId) ?? null,
    );
    bumpCounters(counters, result.kind);

    return 'continue';
  };
}

/** Counts the real Bridge answers of this pass: image, not_modified, absent, unknown. A 5xx/429 is not one. */
function countAnswers(counters: PassCounters): number {
  return counters.fetched + counters.notModified + counters.absent + counters.unknown;
}

/**
 * Asks the Bridge for every due cover with bounded concurrency, folding each answer into `entries`
 * and `counters`. Resolves with whether the pass was cut off: a stop (401, unreachable, timeout) or an
 * error, which is recorded.
 */
async function runPass(
  deps: AnimeCoversDependencies,
  connection: BridgeConnection,
  activeSources: readonly CoverActiveAnimeSource[],
  entries: Record<string, CoverManifestEntry>,
  counters: PassCounters,
  force: boolean,
): Promise<boolean> {
  const sourceByAnimeId = new Map(activeSources.map((source) => [source.animeId, source.sourceKey]));

  try {
    const targets = selectCoverTargets(activeSources, entries, deps.clock.now(), force);
    const outcome = await runWithConcurrency(
      targets,
      COVER_REFRESH_CONCURRENCY,
      buildWorker(deps, connection, entries, counters, sourceByAnimeId),
    );

    return outcome.stopped;
  } catch (error) {
    deps.failures.record({ stage: 'refresh', source: 'pass', reason: 'pass_threw', error });

    return true;
  }
}

/** What `settleRefresh` needs to know about the pass that just ended. */
interface RefreshSettlement {
  readonly baseManifest: CoverManifest;
  readonly entries: Record<string, CoverManifestEntry>;
  readonly entriesBeforePlan: Readonly<Record<string, CoverManifestEntry>>;
  readonly activeAnimeIds: readonly string[];
  readonly counters: PassCounters;
  readonly stopped: boolean;
  readonly inboxFold: PlannedInboxFold;
  /** The manifest could not be read: the pass ran on an empty base and may only rebuild, never clean up. */
  readonly baseFailed: boolean;
}

/**
 * Persists, cleans up and publishes the outcome of one pass, only as far as it proved (see
 * `decideSettlement`). Order is the safety: images move in, then the manifest is written, then
 * deletions and sidecar discards, so a crash in between leaves an extra file, never a manifest
 * pointing at a missing one. Resolves with the summary's outcome.
 */
async function settleRefresh(
  deps: AnimeCoversDependencies,
  settlement: RefreshSettlement,
): Promise<AnimeCoversRefreshSummary['outcome']> {
  const { counters, baseFailed, inboxFold } = settlement;
  const passEnd: CoverPassEnd = { stopped: settlement.stopped, transient: counters.transient };
  const clean = isCleanPass(passEnd, settlement.activeAnimeIds.length);
  const decision = decideSettlement({ clean, baseFailed, learned: countAnswers(counters) });

  if (!decision.proceed) {
    return 'incomplete';
  }

  const folded = await adoptPlannedCovers(deps, inboxFold.plan, settlement.entries, settlement.entriesBeforePlan);
  const { manifest, prunedFileNames } = planManifestToPersist(
    settlement.entries,
    settlement.activeAnimeIds,
    passEnd,
  );

  if (baseFailed || JSON.stringify(manifest) !== JSON.stringify(settlement.baseManifest)) {
    await deps.storage.writeManifest(manifest);
  }

  if (decision.deleteOrphans) {
    const orphans = listOrphanFileNames(manifest, await deps.storage.listFileNames(), prunedFileNames);

    await Promise.all(orphans.map((fileName) => deps.storage.deleteFile(fileName)));
  }

  const toDiscard = decision.discardSuperseded ? [...folded.adopted, ...folded.superseded] : folded.adopted;

  await Promise.all(toDiscard.map((entry) => deps.inbox.discard(entry)));

  if (decision.discardSuperseded) {
    await deps.inbox.discardImageless();
  }

  const discarded = new Set(toDiscard.map((entry) => entry.sidecarFileName));

  publishAnimeCovers({
    status: 'loaded',
    coverUriByAnimeId: buildShownCovers({
      entries: manifest.entries,
      existingFileNames: await findExistingFileNames(deps.storage, manifest.entries),
      inboxEntries: inboxFold.listed.filter((entry) => !discarded.has(entry.sidecarFileName)),
      storageUri: deps.storage.fileUri,
      inboxUri: deps.inbox.imageUri,
    }),
  });

  return clean ? 'completed' : 'incomplete';
}

/**
 * Reads the manifest as the BASE of a write, not to show anything: the writer needs it to know what
 * it is changing. A manifest that cannot be read is recorded and replaced by an empty base, flagged
 * `baseFailed`, so it must not block covers forever yet is never silently treated as "no covers".
 */
async function readBaseManifest(
  deps: AnimeCoversDependencies,
): Promise<{ readonly baseManifest: CoverManifest; readonly baseFailed: boolean }> {
  const read = await deps.storage.readManifest();

  if (read.kind === 'read') {
    return { baseManifest: read.manifest, baseFailed: false };
  }

  if (read.kind === 'failed') {
    deps.failures.record({ stage: 'refresh', source: 'manifest', reason: read.reason, error: read.error });
  }

  return { baseManifest: { version: 1, entries: {} }, baseFailed: read.kind === 'failed' };
}

/** The body of one refresh. Anything it throws is recorded and turned into `aborted` by the caller. */
async function runRefresh(
  rawDb: SQLiteDatabase,
  deps: AnimeCoversDependencies,
  force: boolean,
): Promise<AnimeCoversRefreshSummary> {
  const config = await deps.config.getBridgeConfigSnapshot(rawDb);

  if (!config?.ip || !config?.port || !config?.token) {
    return buildEmptySummary('skipped');
  }

  const { baseManifest, baseFailed } = await readBaseManifest(deps);
  const [existingFileNames, activeSources] = await Promise.all([
    findExistingFileNames(deps.storage, baseManifest.entries),
    deps.config.readActiveAnimeCoverSources(rawDb),
  ]);
  const entries = dropMissingFiles(baseManifest.entries, existingFileNames);
  const entriesBeforePlan = { ...entries };
  const inboxFold = await planInboxFold(deps, entries, baseFailed);
  const connection: BridgeConnection = { ip: config.ip, port: config.port, token: config.token };
  const counters: PassCounters = { fetched: 0, notModified: 0, absent: 0, unknown: 0, transient: 0 };
  const stopped = await runPass(deps, connection, activeSources, entries, counters, force);
  const outcome = await settleRefresh(deps, {
    baseManifest,
    entries,
    entriesBeforePlan,
    activeAnimeIds: activeSources.map((source) => source.animeId),
    counters,
    stopped,
    inboxFold,
    baseFailed,
  });

  return { ...counters, stopped, outcome };
}

/**
 * The refresh use case, the ONLY writer of `covers/`. Its caller guarantees the Bridge was just
 * reached. It reads the manifest as the base of its write, plans the native inbox fold in memory,
 * asks the Bridge for the due covers with bounded concurrency, and only then settles by what the pass
 * proved. Until then it touches neither disk nor screen:
 *
 * - clean pass (no stop, no 5xx/429; zero requests counts): folds the inbox, writes the manifest,
 *   deletes the files it no longer references and the folded pairs, publishes;
 * - cut off but learned something: folds, writes, deletes nothing from `covers/`, discards only
 *   adopted pairs, publishes;
 * - learned nothing (stopped first, or only 5xx/429): nothing at all, the screen keeps what it showed;
 * - an unreadable manifest is recorded and the pass runs on an EMPTY base: only a clean pass rebuilds
 *   and publishes it, without deleting anything and without folding the inbox.
 *
 * `force` revalidates every active cover (manual refresh). Never rejects. Serialized with load.
 * An UNFORCED call returns the tracked pass when one is running or queued; a FORCED call always
 * queues its own pass behind it and becomes the tracked one.
 */
export function refreshAnimeCovers(
  rawDb: SQLiteDatabase,
  options: AnimeCoversRefreshOptions = {},
  deps: AnimeCoversDependencies = DEFAULT_ANIME_COVERS_DEPENDENCIES,
): Promise<AnimeCoversRefreshSummary> {
  const force = options.force ?? false;
  const inFlight = getInFlightRefresh();

  if (inFlight && !force) {
    return inFlight;
  }

  return trackInFlightRefresh(
    runAnimeCoversExclusive(async () => {
      try {
        return await runRefresh(rawDb, deps, force);
      } catch (error) {
        deps.failures.record({ stage: 'refresh', source: 'unexpected', reason: 'refresh_threw', error });
        return buildEmptySummary('aborted');
      }
    }),
  );
}
