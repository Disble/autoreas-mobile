import { Directory, File, Paths } from 'expo-file-system';
import {
  COVER_INBOX_DIRECTORY_NAME,
  COVER_MANIFEST_FILE_NAME,
  COVER_MANIFEST_TEMP_FILE_NAME,
  COVERS_DIRECTORY_NAME,
} from './cover-files.constants';
import { CoverInboxEntrySchema, CoverManifestSchema } from './cover-files.schema';
import type {
  CoverInboxEntry,
  CoverManifest,
  CoverManifestReadResult,
} from './cover-files.types';

/**
 * Keeps only `[A-Za-z0-9-]` unescaped; every other UTF-16 code unit -- a literal underscore
 * included -- becomes a fixed-width `_XXXX` (exactly 4 lowercase hex digits) escape. Because the
 * passthrough set can never itself contain `_`, every `_` in the output unambiguously starts an
 * escape, so no two distinct ids can ever collide on the same sanitized name (unlike a
 * variable-width escape, or one that lets `_` pass through unescaped).
 */
function sanitizeAnimeIdForFileName(animeId: string): string {
  let sanitized = '';

  for (let i = 0; i < animeId.length; i += 1) {
    const char = animeId[i];

    sanitized += /^[A-Za-z0-9-]$/.test(char)
      ? char
      : `_${char.charCodeAt(0).toString(16).padStart(4, '0')}`;
  }

  return sanitized;
}

/** Strips the surrounding quotes off a verbatim quoted ETag and takes its first 16 hex chars. */
function extractEtagToken(etag: string | null, fallbackToken: string): string {
  if (!etag) {
    return fallbackToken;
  }

  const stripped = etag.replace(/^"+|"+$/g, '').trim();

  if (stripped.length === 0) {
    return fallbackToken;
  }

  return stripped.slice(0, 16);
}

/**
 * Builds the on-disk file name for one anime's cover JPEG. The name changes whenever the etag
 * changes (or the caller falls back to `fallbackToken`) because `expo-image` caches by URI, so a
 * stale name would keep serving a stale bitmap after a real cover update.
 */
export function buildCoverFileName(
  animeId: string,
  etag: string | null,
  fallbackToken: string,
): string {
  const sanitizedId = sanitizeAnimeIdForFileName(animeId);
  const etagToken = extractEtagToken(etag, fallbackToken);

  return `${sanitizedId}-${etagToken}.jpg`;
}

/**
 * Normalizes a raw `portada` value into the manifest's `sourceKey` shape, mirroring the bridge's
 * own absent rule: an empty or whitespace-only string, or the literal string `"null"`, counts as
 * no cover, exactly like `null`/`undefined`. Anything else is trimmed and kept verbatim, so the
 * same URL trimmed differently across reads never looks like a source change.
 */
export function normalizeCoverSourceKey(portada: string | null | undefined): string | null {
  if (portada === null || portada === undefined) {
    return null;
  }

  const trimmed = portada.trim();

  if (trimmed.length === 0 || trimmed === 'null') {
    return null;
  }

  return trimmed;
}

/** Resolves the `covers/` directory under the app's document directory. */
function getCoversDirectory(): Directory {
  return new Directory(Paths.document, COVERS_DIRECTORY_NAME);
}

/** Creates the `covers/` directory if it does not exist yet, then returns it. */
function ensureCoversDirectory(): Directory {
  const directory = getCoversDirectory();

  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }

  return directory;
}

/** Resolves the manifest `File` handle inside the covers directory. */
function getManifestFile(): File {
  return new File(getCoversDirectory(), COVER_MANIFEST_FILE_NAME);
}

/**
 * Reads the persisted cover manifest and tells "there is none" apart from "it could not be read".
 * A manifest that exists but cannot be used is never reported as empty: the caller decides what an unusable manifest means, so "no covers" and "could not read" can
 * never be confused (ADR 010, rule 3).
 *
 * - `read`: the manifest parsed and matched the v1 schema.
 * - `missing`: neither the manifest nor its temp file exists. The temp file is read instead when only
 *   it exists: `writeCoverManifest` writes the temp file completely BEFORE it deletes the manifest, so a
 *   write cut off between that delete and the move leaves the newest complete copy there.
 * - `failed`: the file exists but is unreadable, is not JSON, or does not match the v1 schema. Carries
 *   the reason and the underlying error.
 *
 * Never throws and never writes, moves or deletes anything.
 */
export async function readCoverManifest(): Promise<CoverManifestReadResult> {
  let raw: string;

  try {
    const manifestFile = getManifestFile();
    const file = manifestFile.exists
      ? manifestFile
      : new File(getCoversDirectory(), COVER_MANIFEST_TEMP_FILE_NAME);

    if (!file.exists) {
      return { kind: 'missing' };
    }

    raw = await file.text();
  } catch (error) {
    return { kind: 'failed', reason: 'unreadable', error };
  }

  let json: unknown;

  try {
    json = JSON.parse(raw);
  } catch (error) {
    return { kind: 'failed', reason: 'invalid_json', error };
  }

  const parsed = CoverManifestSchema.safeParse(json);

  if (!parsed.success) {
    return { kind: 'failed', reason: 'schema_invalid', error: parsed.error };
  }

  return { kind: 'read', manifest: parsed.data };
}

/**
 * Persists the cover manifest atomically: writes to a temp file first, then moves it over the
 * real manifest file, so a crash mid-write can never leave a half-written manifest on disk.
 */
export async function writeCoverManifest(manifest: CoverManifest): Promise<void> {
  const directory = ensureCoversDirectory();
  const tempFile = new File(directory, COVER_MANIFEST_TEMP_FILE_NAME);

  if (tempFile.exists) {
    tempFile.delete();
  }

  tempFile.create();
  tempFile.write(JSON.stringify(manifest));

  const targetFile = getManifestFile();

  if (targetFile.exists) {
    targetFile.delete();
  }

  tempFile.move(targetFile);
}

/** Writes one cover JPEG's bytes to disk under `fileName`, returning its local `file://` URI. */
export async function writeCoverImage(fileName: string, bytes: Uint8Array): Promise<string> {
  const directory = ensureCoversDirectory();
  const file = new File(directory, fileName);

  if (!file.exists) {
    file.create();
  }

  file.write(bytes);

  return file.uri;
}

/** Reports whether one cover JPEG exists on disk. */
export async function coverFileExists(fileName: string): Promise<boolean> {
  return new File(getCoversDirectory(), fileName).exists;
}

/** Deletes one cover JPEG from disk. A missing file is a silent no-op, never a failure. */
export async function deleteCoverFile(fileName: string): Promise<void> {
  const file = new File(getCoversDirectory(), fileName);

  if (file.exists) {
    file.delete();
  }
}

/** Lists every cover JPEG file name currently on disk, excluding the manifest and its temp file. */
export async function listCoverFileNames(): Promise<readonly string[]> {
  const directory = getCoversDirectory();

  if (!directory.exists) {
    return [];
  }

  return directory.list().reduce<string[]>((names, entry) => {
    if (entry.name.toLowerCase().endsWith('.jpg')) {
      names.push(entry.name);
    }

    return names;
  }, []);
}

/** Resolves the local `file://` URI for one cover JPEG, without touching disk. */
export function getCoverFileUri(fileName: string): string {
  return new File(getCoversDirectory(), fileName).uri;
}

/** Resolves the `covers-inbox/` directory the native background sync downloads covers into. */
function getCoverInboxDirectory(): Directory {
  return new Directory(Paths.document, COVER_INBOX_DIRECTORY_NAME);
}

/**
 * Parses one inbox sidecar read from `sidecarFileName`, returning `null` for anything that is not
 * a valid v1 entry (see `CoverInboxEntrySchema`).
 */
function parseCoverInboxEntry(raw: unknown, sidecarFileName: string): CoverInboxEntry | null {
  const result = CoverInboxEntrySchema.safeParse(raw);

  if (!result.success) {
    return null;
  }

  const { animeId, imageFileName, etag, sourceKey, fetchedAt } = result.data;

  return { animeId, imageFileName, etag, sourceKey, fetchedAt, sidecarFileName };
}

/** Reads and validates one inbox sidecar without changing anything; `null` when it is unusable. */
async function parseCoverInboxSidecarFile(sidecar: File): Promise<CoverInboxEntry | null> {
  try {
    return parseCoverInboxEntry(JSON.parse(await sidecar.text()), sidecar.name);
  } catch {
    return null;
  }
}

/**
 * Lists every complete pair the native background sync left in the inbox, strictly read-only. Only sidecars
 * count: native writes the image first and the sidecar last, so a sidecar means its image is whole.
 * A sidecar that cannot be read or parsed, or whose image is gone, is skipped and left where it is. This is what showing
 * covers uses, because showing must never change what is on disk.
 */
export async function listCoverInboxEntries(): Promise<readonly CoverInboxEntry[]> {
  const directory = getCoverInboxDirectory();

  if (!directory.exists) {
    return [];
  }

  const sidecars = directory.list().filter((entry) => entry.name.toLowerCase().endsWith('.json'));
  const entries = await Promise.all(
    sidecars.map((entry) => parseCoverInboxSidecarFile(new File(directory, entry.name))),
  );

  return entries.filter(
    (entry): entry is CoverInboxEntry => entry !== null && new File(directory, entry.imageFileName).exists,
  );
}

/**
 * Deletes every readable inbox sidecar whose image is gone. Native writes the image first and the
 * sidecar last, so such a sidecar is never a download in progress: it is what stays behind when its
 * image was moved or removed without it. Whole pairs and sidecars that cannot be parsed are left alone.
 */
export async function discardImagelessCoverInboxSidecars(): Promise<void> {
  const directory = getCoverInboxDirectory();

  if (!directory.exists) {
    return;
  }

  const sidecars = directory.list().filter((entry) => entry.name.toLowerCase().endsWith('.json'));
  const entries = await Promise.all(
    sidecars.map((entry) => parseCoverInboxSidecarFile(new File(directory, entry.name))),
  );

  for (const entry of entries) {
    if (entry !== null && !new File(directory, entry.imageFileName).exists) {
      new File(directory, entry.sidecarFileName).delete();
    }
  }
}

/** Resolves the local `file://` URI of one inbox image, without touching disk. */
export function getCoverInboxImageUri(imageFileName: string): string {
  return new File(getCoverInboxDirectory(), imageFileName).uri;
}

/**
 * Moves one inbox image into `covers/` under `fileName`, replacing a file already there. Returns
 * `false` when the inbox image is gone, so the caller adopts nothing for that entry.
 */
export async function adoptCoverInboxImage(imageFileName: string, fileName: string): Promise<boolean> {
  const source = new File(getCoverInboxDirectory(), imageFileName);

  if (!source.exists) {
    return false;
  }

  const target = new File(ensureCoversDirectory(), fileName);

  if (target.exists) {
    target.delete();
  }

  source.move(target);

  return true;
}

/** Deletes one inbox pair (sidecar and image, whichever still exists). Missing files are a no-op. */
export async function discardCoverInboxEntry(entry: CoverInboxEntry): Promise<void> {
  const directory = getCoverInboxDirectory();

  for (const name of [entry.sidecarFileName, entry.imageFileName]) {
    const file = new File(directory, name);

    if (file.exists) {
      file.delete();
    }
  }
}
