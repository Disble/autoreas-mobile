import { BridgeUnreachableError } from '../../infrastructure/api/bridge-client/bridge-client.errors';
import type { CoverManifest, CoverManifestEntry } from '../../infrastructure/cover-files';
import type { CoverPassEnd, CoverPassOutcome } from './anime-covers.types';

/**
 * Decides whether a pass must stop scheduling requests: an explicit 401, or a network failure the
 * Bridge client classified as unreachable (a timeout included). Neither changes a manifest entry.
 */
export function shouldStopCoverPass(outcome: CoverPassOutcome): boolean {
  if (outcome.kind === 'unauthorized') {
    return true;
  }

  return outcome.kind === 'error' && outcome.error instanceof BridgeUnreachableError;
}

/**
 * Whether the pass is conclusive enough to delete anything (ADR 010 rule 4): it ran to the end
 * without being cut off, the Bridge gave no 5xx or 429 for any cover, and there is at least one
 * active anime. An empty active list is read as "the list is not trustworthy yet", never as "every
 * cover is orphaned".
 */
export function isCleanPass(passEnd: CoverPassEnd, activeAnimeCount: number): boolean {
  return !passEnd.stopped && passEnd.transient === 0 && activeAnimeCount > 0;
}

/**
 * What to persist after a pass. After a clean pass the entries of animes that are no longer active
 * are dropped and their files reported for deletion; after any other pass every entry is kept and
 * nothing is reported.
 */
export function planManifestToPersist(
  entries: Readonly<Record<string, CoverManifestEntry>>,
  activeAnimeIds: readonly string[],
  passEnd: CoverPassEnd,
): { readonly manifest: CoverManifest; readonly prunedFileNames: readonly string[] } {
  if (!isCleanPass(passEnd, activeAnimeIds.length)) {
    return { manifest: { version: 1, entries }, prunedFileNames: [] };
  }

  const activeIds = new Set(activeAnimeIds);
  const kept: Record<string, CoverManifestEntry> = {};
  const prunedFileNames: string[] = [];

  for (const [animeId, entry] of Object.entries(entries)) {
    if (activeIds.has(animeId)) {
      kept[animeId] = entry;
    } else if (entry.fileName) {
      prunedFileNames.push(entry.fileName);
    }
  }

  return { manifest: { version: 1, entries: kept }, prunedFileNames };
}

/** Files to delete after a clean pass: the pruned ones plus every file on disk the persisted manifest no longer references. */
export function listOrphanFileNames(
  persisted: CoverManifest,
  onDiskFileNames: readonly string[],
  prunedFileNames: readonly string[],
): readonly string[] {
  const referenced = new Set(
    Object.values(persisted.entries)
      .map((entry) => entry.fileName)
      .filter((fileName): fileName is string => fileName !== null),
  );

  return Array.from(
    new Set([...prunedFileNames, ...onDiskFileNames.filter((fileName) => !referenced.has(fileName))]),
  );
}

/** The facts {@link decideSettlement} weighs. */
export interface SettlementFacts {
  /** The pass ran to the end, with no 5xx/429 answer and at least one active anime. */
  readonly clean: boolean;
  /** The manifest could not be read, so the pass ran on an empty base. */
  readonly baseFailed: boolean;
  /** The manifest to persist differs from the one that was read. */
  readonly manifestChanged: boolean;
  /** Covers the Bridge answered plus inbox covers adopted: what the pass learned. */
  readonly learned: number;
}

/** What a finished pass may do, decided from {@link SettlementFacts}. */
export interface SettlementDecision {
  readonly publish: boolean;
  readonly writeManifest: boolean;
  /** Delete the files the persisted manifest no longer references. Clean pass on a readable base only. */
  readonly deleteOrphans: boolean;
  /** Also discard inbox pairs the app already had a file for. Clean pass only. */
  readonly discardSuperseded: boolean;
}

/**
 * What a finished pass may do. An unreadable manifest is replaced only by a pass that proved itself:
 * a cut-off one leaves disk and screen exactly as they were. A pass that was cut off and learned
 * nothing writes nothing. Only a clean pass on a readable base deletes anything.
 */
export function decideSettlement(facts: SettlementFacts): SettlementDecision {
  if (facts.baseFailed && !facts.clean) {
    return { publish: false, writeManifest: false, deleteOrphans: false, discardSuperseded: false };
  }

  return {
    publish: true,
    writeManifest: (facts.baseFailed || facts.manifestChanged) && (facts.clean || facts.learned > 0),
    deleteOrphans: facts.clean && !facts.baseFailed,
    discardSuperseded: facts.clean,
  };
}
