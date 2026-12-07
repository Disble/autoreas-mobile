import { animeCoversLockState } from './anime-covers-lock.constants';
import type { AnimeCoversRefreshSummary } from './anime-covers.types';

/** Returns the refresh pass currently tracked (running or queued), or `null` when there is none. */
export function getInFlightRefresh(): Promise<AnimeCoversRefreshSummary> | null {
  return animeCoversLockState.inFlightRefresh;
}

/**
 * Registers `refresh` as the tracked pass and clears the guard once it settles -- but only if it is
 * still the tracked one (compare-and-clear). A forced refresh queued behind a running pass replaces
 * the tracked promise with its own; the first pass settling must not clear the forced pass's entry,
 * or a later caller would start a redundant pass instead of joining it.
 */
export function trackInFlightRefresh(
  refresh: Promise<AnimeCoversRefreshSummary>,
): Promise<AnimeCoversRefreshSummary> {
  const tracked: Promise<AnimeCoversRefreshSummary> = refresh.finally(() => {
    if (animeCoversLockState.inFlightRefresh === tracked) {
      animeCoversLockState.inFlightRefresh = null;
    }
  });

  animeCoversLockState.inFlightRefresh = tracked;

  return tracked;
}

/**
 * Runs `task` once every task queued before it has settled, so load and refresh never overlap: a
 * load can never read a manifest a refresh is about to replace, and a refresh can never delete a file
 * a load is about to show. The queue tail is always resolved, never rejected, so a task that fails
 * still lets the next one start.
 */
export function runAnimeCoversExclusive<T>(task: () => Promise<T>): Promise<T> {
  const result = animeCoversLockState.exclusiveTail.then(task);

  animeCoversLockState.exclusiveTail = result.then(
    () => undefined,
    () => undefined,
  );

  return result;
}
