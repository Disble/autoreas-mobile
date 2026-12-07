import { FORCED_REFRESH_WINDOW_MS } from './anime-covers.constants';
import { animeCoversForceState } from './anime-covers-runtime.constants';

/**
 * Marks the next refresh that follows a Bridge contact as FORCED (revalidate every active cover).
 * Call it right before a manual sync. It does nothing by itself: a manual sync that never reaches the
 * Bridge starts no refresh, so offline it changes nothing, and the mark expires.
 */
export function markNextAnimeCoversRefreshForced(now: number = Date.now()): void {
  animeCoversForceState.markedAt = now;
}

/**
 * Consumes the mark for a contact made at `contactAt`: forced only when the mark is still valid and
 * the contact is not older than it. The mark is cleared either way, so it forces at most one refresh.
 */
export function consumeForcedRefresh(contactAt: number, now: number = Date.now()): boolean {
  const { markedAt } = animeCoversForceState;

  animeCoversForceState.markedAt = null;

  return markedAt !== null && contactAt >= markedAt && now - markedAt <= FORCED_REFRESH_WINDOW_MS;
}
