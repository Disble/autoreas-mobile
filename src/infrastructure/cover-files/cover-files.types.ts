/** Lifecycle status of one anime's cover entry in the local manifest. */
export type CoverManifestEntryStatus = 'image' | 'absent' | 'unknown' | 'transient';

/**
 * One anime's cover bookkeeping. `fileName` may stay set while `status` is `'unknown'` or
 * `'transient'` -- an offline-safe cover must never be wiped by a downgraded or old bridge, or by
 * a run of transient failures.
 *
 * `sourceKey` is the normalized `portada` (see `normalizeCoverSourceKey`) this entry was last resolved
 * against, so a later pass can tell a stale schedule from a changed cover.
 */
export interface CoverManifestEntry {
  readonly status: CoverManifestEntryStatus;
  readonly fileName: string | null;
  readonly etag: string | null;
  readonly checkedAt: number | null;
  readonly nextAttemptAt: number;
  readonly failureCount: number;
  readonly sourceKey: string | null;
}

/** Persisted v1 cover manifest: every known anime's cover bookkeeping, keyed by anime id. */
export interface CoverManifest {
  readonly version: 1;
  readonly entries: Readonly<Record<string, CoverManifestEntry>>;
}

/**
 * One cover the native background sync downloaded into the inbox and the cover store has not
 * adopted yet: the sidecar's fields plus `sidecarFileName`, the inbox file it was read from.
 */
export interface CoverInboxEntry {
  readonly animeId: string;
  readonly imageFileName: string;
  readonly etag: string | null;
  readonly sourceKey: string | null;
  readonly fetchedAt: number;
  readonly sidecarFileName: string;
}

/** Why a manifest that exists could not be used: unreadable file, text that is not JSON, or JSON that fails the v1 schema. */
export type CoverManifestReadFailureReason = 'unreadable' | 'invalid_json' | 'schema_invalid';

/**
 * What reading the manifest found. `missing` (no manifest and no temp file) is a normal first-run
 * state; `failed` means a manifest is there but cannot be trusted. The two are never merged, so a
 * caller can never mistake "could not read" for "there are no covers".
 */
export type CoverManifestReadResult =
  | { readonly kind: 'read'; readonly manifest: CoverManifest }
  | { readonly kind: 'missing' }
  | {
      readonly kind: 'failed';
      readonly reason: CoverManifestReadFailureReason;
      readonly error: unknown;
    };
