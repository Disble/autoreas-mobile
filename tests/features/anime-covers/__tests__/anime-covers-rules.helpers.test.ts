import { BridgeUnreachableError } from '../../../../src/infrastructure/api/bridge-client/bridge-client.errors';
import {
  COVER_REVALIDATE_MS,
  COVER_TRANSIENT_BASE_DELAY_MS,
  COVER_TRANSIENT_MAX_DELAY_MS,
  COVER_UNKNOWN_RECHECK_MS,
} from '../../../../src/features/anime-covers/anime-covers.constants';
import { planCoverInboxFold } from '../../../../src/features/anime-covers/anime-covers-fold.helpers';
import {
  computeTransientDelayMs,
  resolveCoverEntry,
} from '../../../../src/features/anime-covers/anime-covers-entry.helpers';
import { selectCoverTargets } from '../../../../src/features/anime-covers/anime-covers-select.helpers';
import {
  decideSettlement,
  isCleanPass,
  listOrphanFileNames,
  planManifestToPersist,
  shouldStopCoverPass,
} from '../../../../src/features/anime-covers/anime-covers-settle.helpers';
import {
  buildShownCovers,
  dropMissingFiles,
} from '../../../../src/features/anime-covers/anime-covers-show.helpers';
import { NOW } from './anime-covers-test.constants';
import { buildEntry, buildInboxEntry } from './anime-covers-test.helpers';

/** Maps a cover file name to its `covers/` URI. */
const storageUri = (fileName: string) => `file:///covers/${fileName}`;
/** Maps an inbox image name to its inbox URI. */
const inboxUri = (fileName: string) => `file:///covers-inbox/${fileName}`;

describe('buildShownCovers', () => {
  it('shows a manifest entry whose file exists, pointing at the covers directory', () => {
    const shown = buildShownCovers({
      entries: { a1: buildEntry({ fileName: 'a1.jpg' }) },
      existingFileNames: new Set(['a1.jpg']),
      inboxEntries: [],
      storageUri,
      inboxUri,
    });

    expect(shown).toEqual({ a1: 'file:///covers/a1.jpg' });
  });

  it('does not show an entry whose file is missing or that has no file', () => {
    const shown = buildShownCovers({
      entries: {
        a1: buildEntry({ fileName: 'a1.jpg' }),
        a2: buildEntry({ fileName: null }),
      },
      existingFileNames: new Set(),
      inboxEntries: [],
      storageUri,
      inboxUri,
    });

    expect(shown).toEqual({});
  });

  it('shows an inbox cover for an anime that has no shown file, pointing at the inbox image', () => {
    const shown = buildShownCovers({
      entries: { a2: buildEntry({ fileName: 'a2.jpg' }) },
      existingFileNames: new Set(['a2.jpg']),
      inboxEntries: [buildInboxEntry({ animeId: 'a1', imageFileName: 'a1-bg.jpg' })],
      storageUri,
      inboxUri,
    });

    expect(shown).toEqual({
      a1: 'file:///covers-inbox/a1-bg.jpg',
      a2: 'file:///covers/a2.jpg',
    });
  });

  it('prefers the file in covers over the inbox cover of the same anime', () => {
    const shown = buildShownCovers({
      entries: { a1: buildEntry({ fileName: 'a1.jpg' }) },
      existingFileNames: new Set(['a1.jpg']),
      inboxEntries: [buildInboxEntry({ animeId: 'a1', imageFileName: 'a1-bg.jpg' })],
      storageUri,
      inboxUri,
    });

    expect(shown).toEqual({ a1: 'file:///covers/a1.jpg' });
  });

  it('shows the inbox cover for an anime whose manifest file is missing', () => {
    const shown = buildShownCovers({
      entries: { a1: buildEntry({ fileName: 'a1.jpg' }) },
      existingFileNames: new Set(),
      inboxEntries: [buildInboxEntry({ animeId: 'a1', imageFileName: 'a1-bg.jpg' })],
      storageUri,
      inboxUri,
    });

    expect(shown).toEqual({ a1: 'file:///covers-inbox/a1-bg.jpg' });
  });

  it('shows the newest inbox cover when the inbox holds two for one anime', () => {
    const shown = buildShownCovers({
      entries: {},
      existingFileNames: new Set(),
      inboxEntries: [
        buildInboxEntry({ animeId: 'a1', imageFileName: 'old.jpg', fetchedAt: 1 }),
        buildInboxEntry({ animeId: 'a1', imageFileName: 'new.jpg', fetchedAt: 9 }),
      ],
      storageUri,
      inboxUri,
    });

    expect(shown).toEqual({ a1: 'file:///covers-inbox/new.jpg' });
  });
});

describe('dropMissingFiles', () => {
  it('treats an entry whose file is missing as having no file, asked again at once', () => {
    const entries = {
      gone: buildEntry({ fileName: 'gone.jpg', etag: '"e"', nextAttemptAt: NOW + 5 }),
      here: buildEntry({ fileName: 'here.jpg', etag: '"h"', nextAttemptAt: NOW + 5 }),
      none: buildEntry({ fileName: null, nextAttemptAt: NOW + 5 }),
    };

    const result = dropMissingFiles(entries, new Set(['here.jpg']));

    expect(result.gone).toEqual({ ...entries.gone, fileName: null, etag: null, nextAttemptAt: 0 });
    expect(result.here).toBe(entries.here);
    expect(result.none).toBe(entries.none);
  });
});

describe('selectCoverTargets', () => {
  const sources = [
    { animeId: 'a1', sourceKey: 'k1' },
    { animeId: 'a2', sourceKey: 'k2' },
    { animeId: 'a3', sourceKey: 'k3' },
  ];

  it('selects an anime without an entry, a due entry and an entry resolved against another source, keeping order', () => {
    const entries = {
      a1: buildEntry({ nextAttemptAt: NOW + 1000, sourceKey: 'old' }),
      a2: buildEntry({ nextAttemptAt: NOW - 1, sourceKey: 'k2' }),
    };

    expect(selectCoverTargets(sources, entries, NOW, false)).toEqual(['a1', 'a2', 'a3']);
  });

  it('skips an entry that is not due and whose source did not change', () => {
    const entries = {
      a1: buildEntry({ nextAttemptAt: NOW + 1000, sourceKey: 'k1' }),
      a2: buildEntry({ nextAttemptAt: NOW + 1000, sourceKey: 'k2' }),
      a3: buildEntry({ nextAttemptAt: NOW + 1000, sourceKey: 'k3' }),
    };

    expect(selectCoverTargets(sources, entries, NOW, false)).toEqual([]);
  });

  it('selects every active anime when forced, due or not', () => {
    const entries = {
      a1: buildEntry({ nextAttemptAt: NOW + 1000, sourceKey: 'k1' }),
      a2: buildEntry({ nextAttemptAt: NOW + 1000, sourceKey: 'k2' }),
    };

    expect(selectCoverTargets(sources, entries, NOW, true)).toEqual(['a1', 'a2', 'a3']);
  });
});

describe('resolveCoverEntry', () => {
  const image = (etag: string | null) => ({ kind: 'image' as const, bytes: new Uint8Array([1]), etag });

  it('replaces the entry on an image answer and schedules revalidation in a day', () => {
    expect(resolveCoverEntry(null, image('"e"'), NOW, 'a1-e.jpg', 'k')).toEqual({
      status: 'image',
      fileName: 'a1-e.jpg',
      etag: '"e"',
      checkedAt: NOW,
      nextAttemptAt: NOW + COVER_REVALIDATE_MS,
      failureCount: 0,
      sourceKey: 'k',
    });
  });

  it('keeps the previous file on not_modified and moves the clocks forward', () => {
    const previous = buildEntry({ fileName: 'a1.jpg', etag: '"e"', failureCount: 2 });

    expect(resolveCoverEntry(previous, { kind: 'not_modified', etag: null }, NOW, 'a1.jpg', 'k')).toMatchObject({
      status: 'image',
      fileName: 'a1.jpg',
      etag: '"e"',
      nextAttemptAt: NOW + COVER_REVALIDATE_MS,
      failureCount: 0,
    });
  });

  it('downgrades not_modified without a previous file to an immediate retry', () => {
    expect(
      resolveCoverEntry(buildEntry({ fileName: null }), { kind: 'not_modified', etag: null }, NOW, null, 'k'),
    ).toMatchObject({ status: 'transient', fileName: null, nextAttemptAt: NOW });
  });

  it('keeps the last good file on absent when the source is unchanged, and clears it when the source changed', () => {
    const previous = buildEntry({ fileName: 'a1.jpg', etag: '"e"', sourceKey: 'k' });

    expect(resolveCoverEntry(previous, { kind: 'absent' }, NOW, null, 'k')).toMatchObject({
      status: 'absent',
      fileName: 'a1.jpg',
      etag: '"e"',
    });
    expect(resolveCoverEntry(previous, { kind: 'absent' }, NOW, null, 'other')).toMatchObject({
      status: 'absent',
      fileName: null,
      etag: null,
    });
  });

  it('never wipes the file on unknown and rechecks in a day', () => {
    const previous = buildEntry({ fileName: 'a1.jpg', etag: '"e"' });

    expect(resolveCoverEntry(previous, { kind: 'unknown' }, NOW, null, 'k')).toMatchObject({
      status: 'unknown',
      fileName: 'a1.jpg',
      nextAttemptAt: NOW + COVER_UNKNOWN_RECHECK_MS,
    });
  });

  it('advances only the failure bookkeeping on transient, honouring Retry-After', () => {
    const previous = buildEntry({ fileName: 'a1.jpg', etag: '"e"', failureCount: 1 });

    expect(
      resolveCoverEntry(previous, { kind: 'transient', status: 503, retryAfterMs: 5000 }, NOW, null, 'k'),
    ).toMatchObject({ fileName: 'a1.jpg', failureCount: 2, nextAttemptAt: NOW + 5000, sourceKey: 'k' });
  });
});

describe('computeTransientDelayMs', () => {
  it('uses the base delay for the first failure, doubles per failure and clamps at the maximum', () => {
    expect(computeTransientDelayMs(1, null)).toBe(COVER_TRANSIENT_BASE_DELAY_MS);
    expect(computeTransientDelayMs(2, null)).toBe(COVER_TRANSIENT_BASE_DELAY_MS * 2);
    expect(computeTransientDelayMs(50, null)).toBe(COVER_TRANSIENT_MAX_DELAY_MS);
    expect(computeTransientDelayMs(3, 1234)).toBe(1234);
  });
});

describe('planCoverInboxFold', () => {
  it('adopts the inbox cover of an anime without a file as a fresh image entry named by its etag', () => {
    const plan = planCoverInboxFold(
      { a2: buildEntry({ fileName: 'a2.jpg' }) },
      [buildInboxEntry({ animeId: 'a1', etag: '"abc"', fetchedAt: 77, sourceKey: 'k1' })],
    );

    expect(plan.superseded).toEqual([]);
    expect(plan.adopt).toHaveLength(1);
    expect(plan.adopt[0].fileName).toBe('a1-abc.jpg');
    expect(plan.adopt[0].manifestEntry).toEqual({
      status: 'image',
      fileName: 'a1-abc.jpg',
      etag: '"abc"',
      checkedAt: 77,
      nextAttemptAt: 77 + COVER_REVALIDATE_MS,
      failureCount: 0,
      sourceKey: 'k1',
    });
  });

  it('adopts for an anime whose entry has no file', () => {
    const plan = planCoverInboxFold({ a1: buildEntry({ fileName: null }) }, [buildInboxEntry({ animeId: 'a1' })]);

    expect(plan.adopt).toHaveLength(1);
  });

  it('supersedes the inbox cover of an anime the app already has a file for', () => {
    const inboxEntry = buildInboxEntry({ animeId: 'a1' });
    const plan = planCoverInboxFold({ a1: buildEntry({ fileName: 'a1.jpg' }) }, [inboxEntry]);

    expect(plan.adopt).toEqual([]);
    expect(plan.superseded).toEqual([inboxEntry]);
  });

  it('adopts only the newest of two inbox covers for one anime and supersedes the other', () => {
    const older = buildInboxEntry({ animeId: 'a1', imageFileName: 'old.jpg', fetchedAt: 1 });
    const newer = buildInboxEntry({ animeId: 'a1', imageFileName: 'new.jpg', fetchedAt: 9 });
    const plan = planCoverInboxFold({}, [older, newer]);

    expect(plan.adopt.map((item) => item.inboxEntry)).toEqual([newer]);
    expect(plan.superseded).toEqual([older]);
  });
});

describe('what a pass may persist and delete', () => {
  it('counts a pass as clean only when it ran to the end, with no transient answer and at least one active anime', () => {
    expect(isCleanPass({ stopped: false, transient: 0 }, 3)).toBe(true);
    expect(isCleanPass({ stopped: true, transient: 0 }, 3)).toBe(false);
    expect(isCleanPass({ stopped: false, transient: 1 }, 3)).toBe(false);
    expect(isCleanPass({ stopped: false, transient: 0 }, 0)).toBe(false);
  });

  it('drops entries of animes no longer active, and reports their files, only after a clean pass', () => {
    const entries = {
      a1: buildEntry({ fileName: 'a1.jpg' }),
      gone: buildEntry({ fileName: 'gone.jpg' }),
    };

    const clean = planManifestToPersist(entries, ['a1'], { stopped: false, transient: 0 });
    const stopped = planManifestToPersist(entries, ['a1'], { stopped: true, transient: 0 });
    const transient = planManifestToPersist(entries, ['a1'], { stopped: false, transient: 2 });

    expect(clean.manifest).toEqual({ version: 1, entries: { a1: entries.a1 } });
    expect(clean.prunedFileNames).toEqual(['gone.jpg']);
    expect(stopped.manifest.entries).toEqual(entries);
    expect(stopped.prunedFileNames).toEqual([]);
    expect(transient.manifest.entries).toEqual(entries);
    expect(transient.prunedFileNames).toEqual([]);
  });

  it('lists as orphans the pruned files plus every file on disk the manifest does not reference', () => {
    const manifest = { version: 1 as const, entries: { a1: buildEntry({ fileName: 'a1.jpg' }) } };

    expect([...listOrphanFileNames(manifest, ['a1.jpg', 'stray.jpg'], ['gone.jpg'])].sort()).toEqual([
      'gone.jpg',
      'stray.jpg',
    ]);
  });

  it('stops on a 401 and on an unreachable Bridge, and on nothing else', () => {
    expect(shouldStopCoverPass({ kind: 'unauthorized' })).toBe(true);
    expect(shouldStopCoverPass({ kind: 'error', error: new BridgeUnreachableError('http://bridge', new Error('down')) })).toBe(true);
    expect(shouldStopCoverPass({ kind: 'error', error: new Error('boom') })).toBe(false);
    expect(shouldStopCoverPass({ kind: 'transient', status: 503, retryAfterMs: null })).toBe(false);
    expect(shouldStopCoverPass({ kind: 'absent' })).toBe(false);
  });

  it('lets a clean pass on a readable base fold, delete orphans and discard superseded inbox pairs, even with nothing learned', () => {
    expect(decideSettlement({ clean: true, baseFailed: false, learned: 2 })).toEqual({
      proceed: true,
      deleteOrphans: true,
      discardSuperseded: true,
    });
    expect(decideSettlement({ clean: true, baseFailed: false, learned: 0 }).proceed).toBe(true);
  });

  it('lets a cut-off pass that learned something proceed but never delete or discard superseded pairs', () => {
    expect(decideSettlement({ clean: false, baseFailed: false, learned: 1 })).toEqual({
      proceed: true,
      deleteOrphans: false,
      discardSuperseded: false,
    });
  });

  it('touches nothing after a pass that learned nothing', () => {
    expect(decideSettlement({ clean: false, baseFailed: false, learned: 0 })).toEqual({
      proceed: false,
      deleteOrphans: false,
      discardSuperseded: false,
    });
  });

  it('rebuilds an unreadable manifest only after a clean pass, without deleting, and touches nothing otherwise', () => {
    expect(decideSettlement({ clean: true, baseFailed: true, learned: 0 })).toEqual({
      proceed: true,
      deleteOrphans: false,
      discardSuperseded: true,
    });
    expect(decideSettlement({ clean: false, baseFailed: true, learned: 3 })).toEqual({
      proceed: false,
      deleteOrphans: false,
      discardSuperseded: false,
    });
  });
});
