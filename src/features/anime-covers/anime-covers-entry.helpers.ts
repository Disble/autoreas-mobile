import type { BridgeAnimeCoverResult } from '../../infrastructure/api';
import type { CoverManifestEntry } from '../../infrastructure/cover-files';
import {
  COVER_REVALIDATE_MS,
  COVER_TRANSIENT_BASE_DELAY_MS,
  COVER_TRANSIENT_MAX_DELAY_MS,
  COVER_UNKNOWN_RECHECK_MS,
} from './anime-covers.constants';

/**
 * Computes the next transient-failure delay: the Bridge's own `Retry-After` when it gave one,
 * otherwise exponential backoff from the base delay, doubling per failure and clamped at the maximum.
 * `failureCount` is the NEW (post-increment) count, so the first failure yields exactly the base.
 */
export function computeTransientDelayMs(failureCount: number, retryAfterMs: number | null): number {
  if (retryAfterMs !== null) {
    return retryAfterMs;
  }

  const exponent = Math.max(failureCount - 1, 0);

  return Math.min(COVER_TRANSIENT_BASE_DELAY_MS * 2 ** exponent, COVER_TRANSIENT_MAX_DELAY_MS);
}

/** `image`: the new file replaces the entry outright (fresh etag, one-day revalidation, failures cleared). */
function resolveImageEntry(
  fileName: string,
  etag: string | null,
  now: number,
  sourceKey: string | null,
): CoverManifestEntry {
  return {
    status: 'image',
    fileName,
    etag,
    checkedAt: now,
    nextAttemptAt: now + COVER_REVALIDATE_MS,
    failureCount: 0,
    sourceKey,
  };
}

/**
 * `not_modified`: the existing file is still current, so only its etag and clocks move forward --
 * unless there is no previous file, where the answer cannot be trusted and the entry becomes an
 * immediate `transient` retry.
 */
function resolveNotModifiedEntry(
  previous: CoverManifestEntry | null,
  etag: string | null,
  now: number,
  sourceKey: string | null,
): CoverManifestEntry {
  if (!previous?.fileName) {
    return {
      status: 'transient',
      fileName: null,
      etag: null,
      checkedAt: previous?.checkedAt ?? null,
      nextAttemptAt: now,
      failureCount: 0,
      sourceKey,
    };
  }

  return {
    status: 'image',
    fileName: previous.fileName,
    etag: etag ?? previous.etag,
    checkedAt: now,
    nextAttemptAt: now + COVER_REVALIDATE_MS,
    failureCount: 0,
    sourceKey,
  };
}

/**
 * `absent`: the Bridge has no cover to serve. With an unchanged source the last good file and etag
 * are KEPT (a file moved on the PC becomes a permanent 204 although nobody edited the cover); only a
 * changed source clears the file.
 */
function resolveAbsentEntry(
  previous: CoverManifestEntry | null,
  now: number,
  sourceKey: string | null,
): CoverManifestEntry {
  const lastGoodFileName = previous?.sourceKey === sourceKey ? (previous?.fileName ?? null) : null;

  return {
    status: 'absent',
    fileName: lastGoodFileName,
    etag: lastGoodFileName ? (previous?.etag ?? null) : null,
    checkedAt: now,
    nextAttemptAt: now + COVER_REVALIDATE_MS,
    failureCount: 0,
    sourceKey,
  };
}

/** `unknown`: a 404 never wipes a file or etag already on disk; a downgraded Bridge must not erase covers. */
function resolveUnknownEntry(
  previous: CoverManifestEntry | null,
  now: number,
  sourceKey: string | null,
): CoverManifestEntry {
  return {
    status: 'unknown',
    fileName: previous?.fileName ?? null,
    etag: previous?.etag ?? null,
    checkedAt: now,
    nextAttemptAt: now + COVER_UNKNOWN_RECHECK_MS,
    failureCount: 0,
    sourceKey,
  };
}

/**
 * `transient`: nothing about the file changes; only the failure bookkeeping advances. `sourceKey` is
 * the key of the request just made, so backoff applies normally right after a source change.
 */
function resolveTransientEntry(
  previous: CoverManifestEntry | null,
  retryAfterMs: number | null,
  now: number,
  sourceKey: string | null,
): CoverManifestEntry {
  const base = previous ?? {
    status: 'transient' as const,
    fileName: null,
    etag: null,
    checkedAt: null,
    failureCount: 0,
  };
  const failureCount = base.failureCount + 1;

  return {
    status: base.status,
    fileName: base.fileName,
    etag: base.etag,
    checkedAt: base.checkedAt,
    nextAttemptAt: now + computeTransientDelayMs(failureCount, retryAfterMs),
    failureCount,
    sourceKey,
  };
}

/**
 * Folds one Bridge cover answer into the next manifest entry for an anime. `newFileName` only
 * matters for the `image` kind; every other kind keeps or clears the previous name. `sourceKey` is
 * stamped on every result so a later pass can tell a stale schedule from a changed cover.
 */
export function resolveCoverEntry(
  previous: CoverManifestEntry | null,
  result: BridgeAnimeCoverResult,
  now: number,
  newFileName: string | null,
  sourceKey: string | null,
): CoverManifestEntry {
  switch (result.kind) {
    case 'image':
      return newFileName === null
        ? resolveTransientEntry(previous, null, now, sourceKey)
        : resolveImageEntry(newFileName, result.etag, now, sourceKey);
    case 'not_modified':
      return resolveNotModifiedEntry(previous, result.etag, now, sourceKey);
    case 'absent':
      return resolveAbsentEntry(previous, now, sourceKey);
    case 'unknown':
      return resolveUnknownEntry(previous, now, sourceKey);
    case 'transient':
      return resolveTransientEntry(previous, result.retryAfterMs, now, sourceKey);
    case 'unauthorized':
    default:
      // The worker stops on `unauthorized` before resolving; the branch exists for the full union.
      return resolveTransientEntry(previous, null, now, sourceKey);
  }
}
