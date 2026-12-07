import type { CoverInboxEntry, CoverManifestEntry } from '../../infrastructure/cover-files';
import type { AdoptedInboxFold, AnimeCoversDependencies, CoverInboxFoldPlan } from './anime-covers.types';

/**
 * Moves the planned inbox images into `covers/` at settle time and fixes `entries` (mutating it) to
 * match what really happened. A pair whose final entry no longer names the planned file (a new image
 * was downloaded, or the answer cleared it) is superseded and moved nowhere; an answer that kept the
 * planned file name (not_modified, transient, unknown) still has its image moved. A pair whose move throws or returns false is skipped: its entry goes back to what it was
 * before the plan, the problem is recorded, and the rest carry on; a sidecar left without its image is
 * removed by the sweep that follows a clean pass.
 */
export async function adoptPlannedCovers(
  deps: AnimeCoversDependencies,
  plan: CoverInboxFoldPlan,
  entries: Record<string, CoverManifestEntry>,
  entriesBeforePlan: Readonly<Record<string, CoverManifestEntry>>,
): Promise<AdoptedInboxFold> {
  const superseded: CoverInboxEntry[] = [...plan.superseded];
  const pending: typeof plan.adopt[number][] = [];

  for (const adoption of plan.adopt) {
    if (entries[adoption.inboxEntry.animeId]?.fileName === adoption.fileName) {
      pending.push(adoption);
    } else {
      superseded.push(adoption.inboxEntry);
    }
  }

  const moved = await Promise.all(
    pending.map(async (adoption) => {
      try {
        const ok = await deps.inbox.adopt(adoption.inboxEntry.imageFileName, adoption.fileName);

        if (!ok) {
          deps.failures.record({ stage: 'refresh', source: 'inbox', reason: 'inbox_image_missing' });
        }

        return ok;
      } catch (error) {
        deps.failures.record({ stage: 'refresh', source: 'inbox', reason: 'inbox_adopt_failed', error });

        return false;
      }
    }),
  );
  const adopted: CoverInboxEntry[] = [];

  pending.forEach((adoption, index) => {
    const { animeId } = adoption.inboxEntry;

    if (moved[index]) {
      adopted.push(adoption.inboxEntry);
    } else if (animeId in entriesBeforePlan) {
      entries[animeId] = entriesBeforePlan[animeId];
    } else {
      delete entries[animeId];
    }
  });

  return { adopted, superseded };
}
