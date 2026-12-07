import { buildCoverFileName } from '../../infrastructure/cover-files/cover-files.helpers';
import type { CoverInboxEntry, CoverManifestEntry } from '../../infrastructure/cover-files';
import { COVER_REVALIDATE_MS } from './anime-covers.constants';
import type { CoverInboxFoldPlan } from './anime-covers.types';

/**
 * Decides what to do with each cover the native background sync left in the inbox. An anime with no
 * file in the manifest gets its newest inbox cover adopted as a fresh `image` entry, named by its
 * etag (or `fetchedAt` without one) and due again after a day. Everything else is superseded: the app
 * already has a file for that anime, or a newer inbox cover of the same anime was adopted.
 */
export function planCoverInboxFold(
  entries: Readonly<Record<string, CoverManifestEntry>>,
  inboxEntries: readonly CoverInboxEntry[],
): CoverInboxFoldPlan {
  const newestByAnime = new Map<string, CoverInboxEntry>();
  const superseded: CoverInboxEntry[] = [];

  for (const inboxEntry of inboxEntries) {
    if (entries[inboxEntry.animeId]?.fileName) {
      superseded.push(inboxEntry);
      continue;
    }

    const current = newestByAnime.get(inboxEntry.animeId);

    if (!current || inboxEntry.fetchedAt > current.fetchedAt) {
      if (current) {
        superseded.push(current);
      }

      newestByAnime.set(inboxEntry.animeId, inboxEntry);
    } else {
      superseded.push(inboxEntry);
    }
  }

  const adopt = Array.from(newestByAnime.values(), (inboxEntry) => {
    const fileName = buildCoverFileName(inboxEntry.animeId, inboxEntry.etag, String(inboxEntry.fetchedAt));

    return {
      inboxEntry,
      fileName,
      manifestEntry: {
        status: 'image' as const,
        fileName,
        etag: inboxEntry.etag,
        checkedAt: inboxEntry.fetchedAt,
        nextAttemptAt: inboxEntry.fetchedAt + COVER_REVALIDATE_MS,
        failureCount: 0,
        sourceKey: inboxEntry.sourceKey,
      },
    };
  });

  return { adopt, superseded };
}
