import type { InboxFoldResult } from './anime-covers.types';

/** Revalidation horizon after a conclusive image, not-modified or absent answer (1 day). */
export const COVER_REVALIDATE_MS = 24 * 60 * 60 * 1000;

/** Recheck horizon after a 404 (unknown anime): an old Bridge or a since-added cover is found within a day. */
export const COVER_UNKNOWN_RECHECK_MS = 24 * 60 * 60 * 1000;

/** Base backoff delay applied to the first transient failure, absent a server `Retry-After`. */
export const COVER_TRANSIENT_BASE_DELAY_MS = 15 * 60 * 1000;

/** Upper bound the exponential transient backoff never exceeds. */
export const COVER_TRANSIENT_MAX_DELAY_MS = 6 * 60 * 60 * 1000;

/** Maximum number of cover requests a pass runs in flight at once. */
export const COVER_REFRESH_CONCURRENCY = 2;

/** Console prefix of every record the default failure recorder writes. */
export const ANIME_COVERS_LOG_PREFIX = '[anime-covers]';

/** How long a manual sync's request to force the next refresh stays valid (2 minutes). A manual sync that never reached the Bridge must not force a later, unrelated refresh. */
export const FORCED_REFRESH_WINDOW_MS = 2 * 60 * 1000;

/** Nothing folded: used when the base manifest is unreadable, so no inbox image is moved into a manifest-less `covers/`. */
export const NO_INBOX_FOLD: InboxFoldResult = { discardAfterWrite: [], discardAfterCleanPass: [], adoptedCount: 0 };
