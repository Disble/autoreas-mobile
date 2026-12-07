import { publishAnimeCovers } from './anime-covers-publish.helpers';
import { runAnimeCoversExclusive } from './anime-covers-lock.helpers';
import { buildShownCovers } from './anime-covers-show.helpers';
import { findExistingFileNames } from './anime-covers-storage.helpers';
import { DEFAULT_ANIME_COVERS_DEPENDENCIES } from './anime-covers-dependencies.constants';
import type { AnimeCoversDependencies } from './anime-covers.types';
import type { CoverInboxEntry } from '../../infrastructure/cover-files';

/** Reads the native inbox; an unreadable inbox only means no inbox covers are shown this time. */
async function readInboxForDisplay(deps: AnimeCoversDependencies): Promise<readonly CoverInboxEntry[]> {
  try {
    return await deps.inbox.list();
  } catch (error) {
    deps.failures.record({ stage: 'load', source: 'inbox', reason: 'inbox_unreadable', error });
    return [];
  }
}

/** The body of the load, without the lock. Any throw is turned into `unavailable` by the caller. */
async function executeLoad(deps: AnimeCoversDependencies): Promise<void> {
  const read = await deps.storage.readManifest();

  if (read.kind === 'failed') {
    deps.failures.record({ stage: 'load', source: 'manifest', reason: read.reason, error: read.error });
    publishAnimeCovers({ status: 'unavailable' });
    return;
  }

  const entries = read.kind === 'read' ? read.manifest.entries : {};
  const [existingFileNames, inboxEntries] = await Promise.all([
    findExistingFileNames(deps.storage, entries),
    readInboxForDisplay(deps),
  ]);

  publishAnimeCovers({
    status: 'loaded',
    coverUriByAnimeId: buildShownCovers({
      entries,
      existingFileNames,
      inboxEntries,
      storageUri: deps.storage.fileUri,
      inboxUri: deps.inbox.imageUri,
    }),
  });
}

/**
 * The load use case: reads what is on disk and publishes it, once, when the app starts. It performs
 * NO write, move or delete of any kind (ADR 010 rules 1 and 3).
 *
 * - manifest read: publishes `loaded` with the covers whose file exists, plus inbox covers for animes
 *   with no shown file.
 * - manifest missing: publishes `loaded` with only the inbox covers.
 * - manifest unusable (or anything throws): publishes `unavailable`, leaves the map on screen exactly
 *   as it is and records the failure. Never rejects.
 *
 * Serialized with refresh: it starts only once every earlier load or refresh has settled.
 */
export function loadAnimeCovers(
  deps: AnimeCoversDependencies = DEFAULT_ANIME_COVERS_DEPENDENCIES,
): Promise<void> {
  return runAnimeCoversExclusive(async () => {
    try {
      await executeLoad(deps);
    } catch (error) {
      deps.failures.record({ stage: 'load', source: 'unexpected', reason: 'load_threw', error });
      publishAnimeCovers({ status: 'unavailable' });
    }
  });
}
