import type { CoverManifestEntry } from '../../infrastructure/cover-files';
import type { CoverActiveAnimeSource } from './anime-covers.types';

/**
 * Selects the active anime ids to ask the Bridge for: no entry yet, a due entry (`now >=
 * nextAttemptAt`), or an entry resolved against a different `sourceKey` than the anime's current
 * `portada` (a changed cover never waits out the old schedule). `force` makes every active anime a target, which is what
 * a manual refresh needs to catch a cover replaced at the same source path. Preserves the order of
 * `activeSources`.
 */
export function selectCoverTargets(
  activeSources: readonly CoverActiveAnimeSource[],
  entries: Readonly<Record<string, CoverManifestEntry>>,
  now: number,
  force = false,
): readonly string[] {
  const targets: string[] = [];

  for (const { animeId, sourceKey } of activeSources) {
    const entry = entries[animeId];

    if (force || !entry || now >= entry.nextAttemptAt || entry.sourceKey !== sourceKey) {
      targets.push(animeId);
    }
  }

  return targets;
}
