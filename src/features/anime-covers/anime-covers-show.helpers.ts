import type { CoverInboxEntry, CoverManifestEntry } from '../../infrastructure/cover-files';

/** Input of {@link buildShownCovers}: everything the rule needs, already read from disk. */
export interface BuildShownCoversInput {
  readonly entries: Readonly<Record<string, CoverManifestEntry>>;
  /** Names of the cover files that exist in `covers/`. */
  readonly existingFileNames: ReadonlySet<string>;
  readonly inboxEntries: readonly CoverInboxEntry[];
  readonly storageUri: (fileName: string) => string;
  readonly inboxUri: (imageFileName: string) => string;
}

/**
 * What the cards show: every manifest entry whose file exists, plus, for an anime with no shown
 * file, its background-downloaded cover from the inbox (the newest one when there are several).
 * Pure: it reads nothing and decides nothing about the disk.
 */
export function buildShownCovers(input: BuildShownCoversInput): Readonly<Record<string, string>> {
  const shown: Record<string, string> = {};

  for (const [animeId, entry] of Object.entries(input.entries)) {
    if (entry.fileName && input.existingFileNames.has(entry.fileName)) {
      shown[animeId] = input.storageUri(entry.fileName);
    }
  }

  const newestInboxByAnime = new Map<string, CoverInboxEntry>();

  for (const inboxEntry of input.inboxEntries) {
    const current = newestInboxByAnime.get(inboxEntry.animeId);

    if (!current || inboxEntry.fetchedAt > current.fetchedAt) {
      newestInboxByAnime.set(inboxEntry.animeId, inboxEntry);
    }
  }

  for (const [animeId, inboxEntry] of newestInboxByAnime) {
    if (!(animeId in shown)) {
      shown[animeId] = input.inboxUri(inboxEntry.imageFileName);
    }
  }

  return shown;
}

/**
 * Treats an entry whose file is no longer on disk as having no file: it loses its name and etag and
 * becomes due at once, so the next answered pass asks the Bridge for it again. Entries whose file
 * exists (or that never had one) are returned unchanged, by reference.
 */
export function dropMissingFiles(
  entries: Readonly<Record<string, CoverManifestEntry>>,
  existingFileNames: ReadonlySet<string>,
): Record<string, CoverManifestEntry> {
  const next: Record<string, CoverManifestEntry> = {};

  for (const [animeId, entry] of Object.entries(entries)) {
    next[animeId] =
      entry.fileName && !existingFileNames.has(entry.fileName)
        ? { ...entry, fileName: null, etag: null, nextAttemptAt: 0 }
        : entry;
  }

  return next;
}
