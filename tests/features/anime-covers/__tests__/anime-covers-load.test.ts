import { useAnimeCoversStore } from '../../../../src/features/anime-covers/anime-covers-store.constants';
import { loadAnimeCovers } from '../../../../src/features/anime-covers/anime-covers-load.helpers';
import { NOW } from './anime-covers-test.constants';
import { buildEntry, buildFakeDeps, buildInboxEntry } from './anime-covers-test.helpers';

/** Wraps entries into a v1 manifest. */
const MANIFEST = (entries: Record<string, ReturnType<typeof buildEntry>>) => ({ version: 1 as const, entries });

describe('loadAnimeCovers', () => {
  beforeEach(() => {
    useAnimeCoversStore.setState({ status: 'not_loaded', coverUriByAnimeId: {} });
  });

  it('publishes `loaded` with the covers whose file exists when the manifest was read, and writes nothing', async () => {
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg' }), a2: buildEntry({ fileName: 'a2.jpg' }) }),
      files: ['a1.jpg', 'a2.jpg'],
    });

    await loadAnimeCovers(fake.deps);

    expect(useAnimeCoversStore.getState()).toEqual({
      status: 'loaded',
      coverUriByAnimeId: { a1: 'file:///covers/a1.jpg', a2: 'file:///covers/a2.jpg' },
    });
    expect(fake.mutations()).toEqual([]);
    expect(fake.failures).toEqual([]);
  });

  it('publishes `loaded` with only the inbox covers when there is no manifest, and writes nothing', async () => {
    const fake = buildFakeDeps({ inbox: [buildInboxEntry({ animeId: 'a1', imageFileName: 'a1-bg.jpg' })] });

    await loadAnimeCovers(fake.deps);

    expect(useAnimeCoversStore.getState()).toEqual({
      status: 'loaded',
      coverUriByAnimeId: { a1: 'file:///covers-inbox/a1-bg.jpg' },
    });
    expect(fake.mutations()).toEqual([]);
  });

  it('keeps what is on screen, goes `unavailable`, records the failure and does nothing else when the manifest cannot be read', async () => {
    useAnimeCoversStore.setState({
      status: 'loaded',
      coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' },
    });
    const error = new Error('EIO');
    const fake = buildFakeDeps({
      manifest: { kind: 'failed', reason: 'unreadable', error },
      files: ['a1.jpg'],
      inbox: [buildInboxEntry({ animeId: 'a9' })],
    });

    await loadAnimeCovers(fake.deps);

    expect(useAnimeCoversStore.getState()).toEqual({
      status: 'unavailable',
      coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' },
    });
    expect(fake.failures).toEqual([{ stage: 'load', source: 'manifest', reason: 'unreadable', error }]);
    expect(fake.mutations()).toEqual([]);
    expect(fake.deps.inbox.list).not.toHaveBeenCalled();
    expect(fake.deps.storage.fileExists).not.toHaveBeenCalled();
  });

  it('shows an inbox cover for an anime that has no file and keeps the covers that have one', async () => {
    const fake = buildFakeDeps({
      manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg' }) }),
      files: ['a1.jpg'],
      inbox: [buildInboxEntry({ animeId: 'a2', imageFileName: 'a2-bg.jpg' })],
    });

    await loadAnimeCovers(fake.deps);

    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({
      a1: 'file:///covers/a1.jpg',
      a2: 'file:///covers-inbox/a2-bg.jpg',
    });
    expect(fake.mutations()).toEqual([]);
  });

  it('does not show an entry whose file is missing and does not rewrite the manifest for it', async () => {
    const fake = buildFakeDeps({
      manifest: MANIFEST({
        a1: buildEntry({ fileName: 'gone.jpg', nextAttemptAt: NOW + 1000 }),
        a2: buildEntry({ fileName: 'a2.jpg' }),
      }),
      files: ['a2.jpg'],
    });

    await loadAnimeCovers(fake.deps);

    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a2: 'file:///covers/a2.jpg' });
    expect(fake.mutations()).toEqual([]);
    expect(fake.writtenManifests).toEqual([]);
  });

  it('still shows the manifest covers and records the failure when the inbox cannot be read', async () => {
    const error = new Error('EACCES');
    const fake = buildFakeDeps(
      { manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg' }) }), files: ['a1.jpg'] },
      {},
    );

    (fake.deps.inbox.list as jest.Mock).mockRejectedValueOnce(error);

    await loadAnimeCovers(fake.deps);

    expect(useAnimeCoversStore.getState()).toEqual({
      status: 'loaded',
      coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' },
    });
    expect(fake.failures).toEqual([{ stage: 'load', source: 'inbox', reason: 'inbox_unreadable', error }]);
  });

  it('goes `unavailable`, keeps the map and records an unexpected error', async () => {
    useAnimeCoversStore.setState({ status: 'loaded', coverUriByAnimeId: { a1: 'file:///covers/a1.jpg' } });
    const error = new Error('boom');
    const fake = buildFakeDeps({ manifest: MANIFEST({ a1: buildEntry({ fileName: 'a1.jpg' }) }) });

    (fake.deps.storage.fileExists as jest.Mock).mockRejectedValueOnce(error);

    await expect(loadAnimeCovers(fake.deps)).resolves.toBeUndefined();

    expect(useAnimeCoversStore.getState().status).toBe('unavailable');
    expect(useAnimeCoversStore.getState().coverUriByAnimeId).toEqual({ a1: 'file:///covers/a1.jpg' });
    expect(fake.failures).toEqual([{ stage: 'load', source: 'unexpected', reason: 'load_threw', error }]);
    expect(fake.mutations()).toEqual([]);
  });
});
