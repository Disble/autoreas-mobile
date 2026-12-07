import type { SQLiteDatabase } from 'expo-sqlite';
import { useAnimeCoversStore } from '../../../../src/features/anime-covers/anime-covers-store.constants';
import { refreshAnimeCovers } from '../../../../src/features/anime-covers/anime-covers-refresh.helpers';
import { COVER_REVALIDATE_MS } from '../../../../src/features/anime-covers/anime-covers.constants';
import { NOW } from './anime-covers-test.constants';
import { buildEntry, buildFakeDeps, buildInboxEntry, foldable, imageAnswer, MANIFEST, scriptBridge, unreachable } from './anime-covers-test.helpers';

/** A database handle stand-in; the fake ports never touch it. */
const rawDb = {} as SQLiteDatabase;
describe('refreshAnimeCovers', () => {
  beforeEach(() => {
    useAnimeCoversStore.setState({ status: 'not_loaded', coverUriByAnimeId: {} });
  });

  it('records an unreadable manifest, rebuilds from an empty base after a clean pass, and deletes no file from covers', async () => {
    useAnimeCoversStore.setState({ status: 'unavailable', coverUriByAnimeId: {} });
    const error = new Error('bad json');
    const fake = buildFakeDeps({
      manifest: { kind: 'failed', reason: 'invalid_json', error },
      files: ['old.jpg', 'stray.jpg'],
      active: ['a1'],
      inbox: [buildInboxEntry({ animeId: 'a2' })],
    });

    scriptBridge(fake, { a1: imageAnswer('"n"') });

    const summary = await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(summary.outcome).toBe('completed');
    expect(fake.failures).toEqual([{ stage: 'refresh', source: 'manifest', reason: 'invalid_json', error }]);
    expect(fake.callLog.filter((call) => /^(writeImage|writeManifest|deleteFile|adopt|discard)/.test(call))).toEqual([
      'writeImage:a1-n.jpg',
      'writeManifest',
      'discardImageless',
    ]);
    expect(Object.keys(fake.writtenManifests[0].entries)).toEqual(['a1']);
    expect(useAnimeCoversStore.getState()).toEqual({
      status: 'loaded',
      coverUriByAnimeId: { a1: 'file:///covers/a1-n.jpg', a2: 'file:///covers-inbox/a2-bg.jpg' },
    });
  });

  it('writes no manifest, deletes nothing and publishes nothing when the manifest is unreadable and the pass was cut off', async () => {
    useAnimeCoversStore.setState({ status: 'loaded', coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' } });
    const error = new Error('EIO');
    const fake = buildFakeDeps({
      manifest: { kind: 'failed', reason: 'unreadable', error },
      files: ['a1.jpg', 'stray.jpg'],
      active: ['a1'],
      inbox: [buildInboxEntry({ animeId: 'a2' })],
    });

    scriptBridge(fake, { a1: unreachable() });

    const summary = await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(summary.outcome).toBe('incomplete');
    expect(fake.mutations()).toEqual([]);
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a1: 'file:///covers/a1.jpg' });
    expect(fake.failures).toEqual([{ stage: 'refresh', source: 'manifest', reason: 'unreadable', error }]);
  });

  it('treats an unreadable manifest followed by a transient answer like a cut-off pass', async () => {
    const fake = buildFakeDeps({
      manifest: { kind: 'failed', reason: 'schema_invalid', error: new Error('x') },
      files: ['stray.jpg'],
      active: ['a1'],
    });

    scriptBridge(fake, { a1: { kind: 'transient', status: 503, retryAfterMs: null } });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(fake.mutations()).toEqual([]);
  });

  it('does nothing at all when no Bridge is configured', async () => {
    const fake = buildFakeDeps({ manifest: MANIFEST({}), active: ['a1'] });

    (fake.deps.config.getBridgeConfigSnapshot as jest.Mock).mockResolvedValueOnce(null);

    const summary = await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(summary.outcome).toBe('skipped');
    expect(fake.callLog).toEqual([]);
    expect(useAnimeCoversStore.getState().status).toBe('not_loaded');
  });

  it('after a pass answered to the end: writes the manifest, THEN deletes the files it no longer references, then publishes', async () => {
    const fake = buildFakeDeps({
      manifest: MANIFEST({
        a1: buildEntry({ fileName: 'a1-old.jpg', etag: '"old"', nextAttemptAt: NOW - 1 }),
        gone: buildEntry({ fileName: 'gone.jpg', nextAttemptAt: NOW + 1000 }),
      }),
      files: ['a1-old.jpg', 'gone.jpg', 'stray.jpg'],
      active: ['a1'],
    });

    scriptBridge(fake, { a1: imageAnswer('"new"') });

    const summary = await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(summary).toMatchObject({ outcome: 'completed', fetched: 1, stopped: false });
    expect(fake.callLog.filter((call) => /^(writeImage|writeManifest|deleteFile)/.test(call))).toEqual([
      'writeImage:a1-new.jpg',
      'writeManifest',
      expect.stringMatching(/^deleteFile:/),
      expect.stringMatching(/^deleteFile:/),
      expect.stringMatching(/^deleteFile:/),
    ]);
    expect(fake.callLog.filter((call) => call.startsWith('deleteFile')).sort()).toEqual([
      'deleteFile:a1-old.jpg',
      'deleteFile:gone.jpg',
      'deleteFile:stray.jpg',
    ]);
    expect(Object.keys(fake.writtenManifests[0].entries)).toEqual(['a1']);
    expect(fake.writtenManifests[0].entries.a1).toMatchObject({
      fileName: 'a1-new.jpg',
      nextAttemptAt: NOW + COVER_REVALIDATE_MS,
    });
    expect(useAnimeCoversStore.getState()).toEqual({
      status: 'loaded',
      coverUriByAnimeId: { a1: 'file:///covers/a1-new.jpg' },
    });
  });

  it('deletes nothing from covers when the pass was stopped midway, and persists what it answered', async () => {
    const fake = buildFakeDeps({
      manifest: MANIFEST({
        a1: buildEntry({ fileName: 'a1.jpg' }),
        a2: buildEntry({ fileName: 'a2.jpg' }),
        gone: buildEntry({ fileName: 'gone.jpg', nextAttemptAt: NOW + 1000 }),
      }),
      files: ['a1.jpg', 'a2.jpg', 'gone.jpg', 'stray.jpg'],
      active: ['a1', 'a2'],
    });

    scriptBridge(fake, { a1: imageAnswer('"n1"'), a2: unreachable() });
    (fake.deps.source.getAnimeCover as jest.Mock).mockImplementationOnce(async () => imageAnswer('"n1"'));

    const summary = await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(summary).toMatchObject({ outcome: 'incomplete', stopped: true });
    expect(fake.callLog.some((call) => call.startsWith('deleteFile'))).toBe(false);
    expect(fake.writtenManifests).toHaveLength(1);
    expect(Object.keys(fake.writtenManifests[0].entries).sort()).toEqual(['a1', 'a2', 'gone']);
    expect(fake.writtenManifests[0].entries.a1.fileName).toBe('a1-n1.jpg');
    expect(fake.writtenManifests[0].entries.a2.fileName).toBe('a2.jpg');
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({
      a1: 'file:///covers/a1-n1.jpg',
      a2: 'file:///covers/a2.jpg',
      gone: 'file:///covers/gone.jpg',
    });
  });

  it('deletes nothing when one answer was transient (5xx or 429), even though every other cover was answered', async () => {
    const fake = buildFakeDeps({
      manifest: MANIFEST({
        a1: buildEntry({ fileName: 'a1.jpg', etag: '"1"' }),
        a2: buildEntry({ fileName: 'a2.jpg', etag: '"2"' }),
        gone: buildEntry({ fileName: 'gone.jpg', nextAttemptAt: NOW + 1000 }),
      }),
      files: ['a1.jpg', 'a2.jpg', 'gone.jpg', 'stray.jpg'],
      active: ['a1', 'a2'],
    });

    scriptBridge(fake, { a1: { kind: 'not_modified', etag: '"1"' }, a2: { kind: 'transient', status: 503, retryAfterMs: null } });

    const summary = await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(summary).toMatchObject({ outcome: 'incomplete', transient: 1, stopped: false });
    expect(fake.callLog.some((call) => call.startsWith('deleteFile'))).toBe(false);
    expect(fake.writtenManifests[0].entries.gone).toBeDefined();
    expect(fake.writtenManifests[0].entries.a2).toMatchObject({ fileName: 'a2.jpg', failureCount: 1 });
    expect(useAnimeCoversStore.getState().coverUriByAnimeId.a2).toBe('file:///covers/a2.jpg');
  });

  it('changes no shown cover and writes nothing when the Bridge is unreachable from the first request', async () => {
    useAnimeCoversStore.setState({
      status: 'loaded',
      coverUriByAnimeId: { a1: 'file:///covers/a1.jpg', a2: 'file:///covers/a2.jpg' },
    });
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg' }), a2: buildEntry({ fileName: 'a2.jpg' }) }),
      files: ['a1.jpg', 'a2.jpg'],
      active: ['a1', 'a2'],
    });

    scriptBridge(fake, { a1: unreachable(), a2: unreachable() });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({
      a1: 'file:///covers/a1.jpg',
      a2: 'file:///covers/a2.jpg',
    });
    expect(fake.mutations()).toEqual([]);
  });

  it('stops on a 401 like an unreachable Bridge: nothing deleted, shown covers unchanged', async () => {
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg' }) }),
      files: ['a1.jpg', 'stray.jpg'],
      active: ['a1'],
    });

    scriptBridge(fake, { a1: { kind: 'unauthorized' } });

    const summary = await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(summary.stopped).toBe(true);
    expect(fake.mutations()).toEqual([]);
  });

  it('asks the Bridge for every active cover when forced, due or not, and only for the due ones otherwise', async () => {
    const entries = {
      a1: buildEntry({ fileName: 'a1.jpg', etag: '"1"', nextAttemptAt: NOW + 1000, sourceKey: 'source-a1' }),
      a2: buildEntry({ fileName: 'a2.jpg', etag: '"2"', nextAttemptAt: NOW + 1000, sourceKey: 'source-a2' }),
    };
    const unforced = buildFakeDeps({ manifest: MANIFEST(entries), files: ['a1.jpg', 'a2.jpg'], active: ['a1', 'a2'] });
    const forced = buildFakeDeps({ manifest: MANIFEST(entries), files: ['a1.jpg', 'a2.jpg'], active: ['a1', 'a2'] });

    scriptBridge(unforced, {});
    scriptBridge(forced, {});

    await refreshAnimeCovers(rawDb, {}, unforced.deps);
    await refreshAnimeCovers(rawDb, { force: true }, forced.deps);

    expect(unforced.deps.source.getAnimeCover).not.toHaveBeenCalled();
    expect((forced.deps.source.getAnimeCover as jest.Mock).mock.calls.map((call) => call[1]).sort()).toEqual([
      'a1',
      'a2',
    ]);
    expect((forced.deps.source.getAnimeCover as jest.Mock).mock.calls[0][2]).toEqual({ ifNoneMatch: '"1"' });
  });

  it('asks again, without an etag, for an entry whose file is missing', async () => {
    const fake = buildFakeDeps({
      manifest: MANIFEST({
        a1: buildEntry({ fileName: 'gone.jpg', etag: '"1"', nextAttemptAt: NOW + 1000, sourceKey: 'source-a1' }),
      }),
      files: [],
      active: ['a1'],
    });

    scriptBridge(fake, { a1: imageAnswer('"2"') });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect((fake.deps.source.getAnimeCover as jest.Mock).mock.calls[0][2]).toEqual({ ifNoneMatch: null });
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a1: 'file:///covers/a1-2.jpg' });
  });

  it('folds an inbox cover into covers and discards its pair only after the manifest write', async () => {
    const pair = buildInboxEntry({ animeId: 'a1', imageFileName: 'a1-bg.jpg', etag: '"bg"', fetchedAt: NOW, sourceKey: 'source-a1' });
    const fake = buildFakeDeps({ manifest: MANIFEST({}), inbox: [pair], active: ['a1'] });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(fake.mutations()).toEqual(['adopt:a1-bg.jpg->a1-bg.jpg', 'writeManifest', `discard:${pair.sidecarFileName}`, 'discardImageless']);
    expect(fake.writtenManifests[0].entries.a1).toMatchObject({ fileName: 'a1-bg.jpg', status: 'image' });
    expect(fake.deps.source.getAnimeCover).not.toHaveBeenCalled();
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a1: 'file:///covers/a1-bg.jpg' });
  });

  it('keeps a superseded inbox pair when the pass did not run to the end, and discards it when it did', async () => {
    const pair = buildInboxEntry({ animeId: 'a1' });
    const stopped = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg', sourceKey: 'source-a1', nextAttemptAt: NOW + 1000 }), a2: buildEntry({ fileName: 'a2.jpg' }) }),
      files: ['a1.jpg', 'a2.jpg'],
      inbox: [pair],
      active: ['a1', 'a2'],
    });
    const clean = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg', sourceKey: 'source-a1', nextAttemptAt: NOW + 1000 }) }),
      files: ['a1.jpg'],
      inbox: [pair],
      active: ['a1'],
    });

    scriptBridge(stopped, { a2: unreachable() });

    await refreshAnimeCovers(rawDb, {}, stopped.deps);
    await refreshAnimeCovers(rawDb, {}, clean.deps);

    expect(stopped.callLog).not.toContain(`discard:${pair.sidecarFileName}`);
    expect(clean.callLog).toContain(`discard:${pair.sidecarFileName}`);
  });

  it('skips an inbox pair whose image is gone: keeps its previous entry, is recorded, and its sidecar goes in the clean-pass sweep; the others carry on', async () => {
    const previous = buildEntry({ status: 'absent', nextAttemptAt: NOW + 1000, sourceKey: 'source-a1' });
    const gone = foldable('a1');
    const kept = foldable('a2');
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: previous }),
      inbox: [gone, kept],
      inboxImages: ['a2-bg.jpg'],
      active: ['a1', 'a2'],
    });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(fake.mutations()).toEqual([
      'adopt:a1-bg.jpg->a1-bg.jpg',
      'adopt:a2-bg.jpg->a2-bg.jpg',
      'writeManifest',
      `discard:${kept.sidecarFileName}`,
      'discardImageless',
    ]);
    expect(fake.writtenManifests[0].entries.a1).toEqual(previous);
    expect(fake.writtenManifests[0].entries.a2).toMatchObject({ fileName: 'a2-bg.jpg' });
    expect(fake.failures).toEqual([{ stage: 'refresh', source: 'inbox', reason: 'inbox_image_missing' }]);
  });

  it('moves the inbox image and keeps the cover when a forced refresh gets not_modified for the planned entry', async () => {
    const pair = foldable('a1');
    const fake = buildFakeDeps({ manifest: MANIFEST({}), inbox: [pair], active: ['a1'] });

    scriptBridge(fake, { a1: { kind: 'not_modified', etag: '"bg"' } });

    await refreshAnimeCovers(rawDb, { force: true }, fake.deps);

    expect(fake.mutations()).toEqual(['adopt:a1-bg.jpg->a1-bg.jpg', 'writeManifest', `discard:${pair.sidecarFileName}`, 'discardImageless']);
    expect(fake.writtenManifests[0].entries.a1).toMatchObject({ fileName: 'a1-bg.jpg' });
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a1: 'file:///covers/a1-bg.jpg' });
  });

  it('moves the inbox image of an entry that got a transient answer in a pass that learned something', async () => {
    const pair = foldable('a1');
    const fake = buildFakeDeps({ manifest: MANIFEST({}), inbox: [pair], active: ['a1', 'a2'] });

    scriptBridge(fake, { a1: { kind: 'transient', status: 503, retryAfterMs: null }, a2: { kind: 'absent' } });

    await refreshAnimeCovers(rawDb, { force: true }, fake.deps);

    expect(fake.mutations()).toEqual(['adopt:a1-bg.jpg->a1-bg.jpg', 'writeManifest', `discard:${pair.sidecarFileName}`]);
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a1: 'file:///covers/a1-bg.jpg' });
  });

  it('moves no inbox image for an anime the pass answered, and discards that pair after a clean pass', async () => {
    const pair = foldable('a1', { sourceKey: 'old-source' });
    const fake = buildFakeDeps({ manifest: MANIFEST({}), inbox: [pair], active: ['a1'] });

    scriptBridge(fake, { a1: imageAnswer('"n"') });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(fake.callLog.filter((call) => call.startsWith('adopt:'))).toEqual([]);
    expect(fake.writtenManifests[0].entries.a1).toMatchObject({ fileName: 'a1-n.jpg' });
    expect(fake.callLog).toContain(`discard:${pair.sidecarFileName}`);
  });

  it('does not stop at an adopt that throws: the other pair is adopted and the error is recorded', async () => {
    const bad = foldable('a1');
    const good = foldable('a2');
    const fake = buildFakeDeps({ manifest: MANIFEST({}), inbox: [bad, good], active: ['a1', 'a2'] });
    const error = new Error('EIO');
    const adopt = fake.deps.inbox.adopt as jest.Mock;
    const realAdopt = adopt.getMockImplementation()!;

    adopt.mockImplementation(async (image: string, file: string) => (image === 'a1-bg.jpg' ? Promise.reject(error) : realAdopt(image, file)));

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(Object.keys(fake.writtenManifests[0].entries)).toEqual(['a2']);
    expect(fake.callLog).toContain(`discard:${good.sidecarFileName}`);
    expect(fake.callLog).not.toContain(`discard:${bad.sidecarFileName}`);
    expect(fake.failures).toEqual([{ stage: 'refresh', source: 'inbox', reason: 'inbox_adopt_failed', error }]);
  });

  it('keeps an inbox cover that was not folded on screen after a refresh publishes', async () => {
    const pair = buildInboxEntry({ animeId: 'a2', imageFileName: 'a2-bg.jpg' });
    const fake = buildFakeDeps({
      manifest: { kind: 'failed', reason: 'invalid_json', error: new Error('bad') },
      inbox: [pair],
      active: ['a1'],
    });

    scriptBridge(fake, { a1: imageAnswer('"n"') });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({
      a1: 'file:///covers/a1-n.jpg',
      a2: 'file:///covers-inbox/a2-bg.jpg',
    });
  });

  it('moves, writes and discards nothing for an inbox cover when every cover call is unreachable, and keeps it on screen', async () => {
    const pair = buildInboxEntry({ animeId: 'a1' });
    const fake = buildFakeDeps({ manifest: MANIFEST({}), inbox: [pair], active: ['a1'] });

    useAnimeCoversStore.setState({ status: 'loaded', coverUriByAnimeId: { a1: 'file:///covers-inbox/a1-bg.jpg' } });
    (fake.deps.source.getAnimeCover as jest.Mock).mockRejectedValue(unreachable());

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(fake.mutations()).toEqual([]);
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a1: 'file:///covers-inbox/a1-bg.jpg' });
  });

  it('leaves the screen as it was when the manifest reads missing at refresh time and the Bridge is down', async () => {
    const fake = buildFakeDeps({ manifest: MANIFEST({}), active: ['a1'] });

    useAnimeCoversStore.setState({ status: 'loaded', coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' } });
    (fake.deps.storage.readManifest as jest.Mock).mockResolvedValue({ kind: 'missing' });
    (fake.deps.source.getAnimeCover as jest.Mock).mockRejectedValue(unreachable());

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(fake.mutations()).toEqual([]);
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a1: 'file:///covers/a1.jpg' });
  });

  it('after a pass cut off following one real answer: folds and writes, deletes nothing, discards only adopted pairs', async () => {
    const adoptedPair = foldable('a3');
    const supersededPair = buildInboxEntry({ animeId: 'a1', imageFileName: 'a1-old.jpg', sidecarFileName: 'a1-old.json' });
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg', sourceKey: 'source-a1', nextAttemptAt: NOW + 1000 }), gone: buildEntry({ fileName: 'g.jpg' }) }),
      files: ['a1.jpg', 'g.jpg', 'stray.jpg'],
      inbox: [adoptedPair, supersededPair],
      active: ['a1', 'a2', 'a3', 'a4'],
    });

    scriptBridge(fake, { a2: { kind: 'absent' }, a4: unreachable() });

    const summary = await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(summary.outcome).toBe('incomplete');
    expect(fake.mutations()).toEqual(['adopt:a3-bg.jpg->a3-bg.jpg', 'writeManifest', `discard:${adoptedPair.sidecarFileName}`]);
    expect(useAnimeCoversStore.getState().status).toBe('loaded');
  });

  it('removes a cover from the screen only because a Bridge answer cleared its file', async () => {
    useAnimeCoversStore.setState({ status: 'loaded', coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' } });
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg', sourceKey: 'old-source' }) }),
      files: ['a1.jpg'],
      active: ['a1'],
    });

    scriptBridge(fake, { a1: { kind: 'absent' } });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({});
  });

  it('deletes nothing when the active list is empty, since an empty list is not proof that covers are orphaned', async () => {
    useAnimeCoversStore.setState({ status: 'loaded', coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' } });
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg', nextAttemptAt: NOW + 1000 }) }),
      files: ['a1.jpg', 'stray.jpg'],
      active: [],
    });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(fake.mutations()).toEqual([]);
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a1: 'file:///covers/a1.jpg' });
  });

  it('records an error thrown mid-pass, deletes nothing and still persists what was answered', async () => {
    const error = new Error('disk full');
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg' }), a2: buildEntry({ fileName: 'a2.jpg' }) }),
      files: ['a1.jpg', 'a2.jpg', 'stray.jpg'],
      active: ['a1', 'a2'],
    });

    scriptBridge(fake, { a1: imageAnswer('"n"'), a2: { kind: 'not_modified', etag: null } });
    (fake.deps.storage.writeImage as jest.Mock).mockRejectedValueOnce(error);

    const summary = await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(summary.outcome).toBe('incomplete');
    expect(fake.callLog.some((call) => call.startsWith('deleteFile'))).toBe(false);
    expect(fake.failures).toEqual([{ stage: 'refresh', source: 'pass', reason: 'pass_threw', error }]);
    expect(fake.writtenManifests).toHaveLength(1);
  });

  it('turns `unavailable` into `loaded` once a refresh could read the manifest', async () => {
    useAnimeCoversStore.setState({ status: 'unavailable', coverUriByAnimeId: {} });
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg', nextAttemptAt: NOW + 1000, sourceKey: 'source-a1' }) }),
      files: ['a1.jpg'],
      active: ['a1'],
    });

    await refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(useAnimeCoversStore.getState()).toEqual({
      status: 'loaded',
      coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' },
    });
  });
});
