import type { SQLiteDatabase } from 'expo-sqlite';
import type { CoverManifestReadResult } from '../../../../src/infrastructure/cover-files';
import { useAnimeCoversStore } from '../../../../src/features/anime-covers/anime-covers-store.constants';
import { loadAnimeCovers } from '../../../../src/features/anime-covers/anime-covers-load.helpers';
import { refreshAnimeCovers } from '../../../../src/features/anime-covers/anime-covers-refresh.helpers';
import { buildEntry, buildFakeDeps, createDeferred } from './anime-covers-test.helpers';

/** A database handle stand-in; the fake ports never touch it. */
const rawDb = {} as SQLiteDatabase;
/** Lets every pending microtask and timer-less continuation run. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
/** A manifest with one cover whose file exists. */
const MANIFEST = { version: 1 as const, entries: { a1: buildEntry({ fileName: 'a1.jpg' }) } };

describe('anime covers serialization', () => {
  beforeEach(() => {
    useAnimeCoversStore.setState({ status: 'not_loaded', coverUriByAnimeId: {} });
  });

  it('does not start a refresh while a load is still running, and runs it right after', async () => {
    const fake = buildFakeDeps({ manifest: MANIFEST, files: ['a1.jpg'], active: ['a1'] });
    const gate = createDeferred<CoverManifestReadResult>();

    (fake.deps.storage.readManifest as jest.Mock).mockImplementationOnce(() => gate.promise);

    const load = loadAnimeCovers(fake.deps);
    const refresh = refreshAnimeCovers(rawDb, {}, fake.deps);

    await flush();

    expect(fake.deps.storage.readManifest).toHaveBeenCalledTimes(1);
    expect(fake.deps.config.getBridgeConfigSnapshot).not.toHaveBeenCalled();

    gate.resolve({ kind: 'read', manifest: MANIFEST });
    await Promise.all([load, refresh]);

    expect(fake.deps.storage.readManifest).toHaveBeenCalledTimes(2);
    expect(fake.deps.config.getBridgeConfigSnapshot).toHaveBeenCalledTimes(1);
  });

  it('does not start a load while a refresh is still running', async () => {
    const fake = buildFakeDeps({ manifest: MANIFEST, files: ['a1.jpg'], active: ['a1'] });
    const gate = createDeferred<{ kind: 'absent' }>();

    (fake.deps.source.getAnimeCover as jest.Mock).mockImplementationOnce(() => gate.promise);

    const refresh = refreshAnimeCovers(rawDb, {}, fake.deps);

    await flush();

    const load = loadAnimeCovers(fake.deps);

    await flush();

    expect(fake.deps.storage.readManifest).toHaveBeenCalledTimes(1);

    gate.resolve({ kind: 'absent' });
    await Promise.all([refresh, load]);

    expect(fake.deps.storage.readManifest).toHaveBeenCalledTimes(2);
  });

  it('lets an unforced refresh requested while one runs join it instead of starting a second pass', async () => {
    const fake = buildFakeDeps({ manifest: MANIFEST, files: ['a1.jpg'], active: ['a1'] });
    const gate = createDeferred<{ kind: 'absent' }>();

    (fake.deps.source.getAnimeCover as jest.Mock).mockImplementationOnce(() => gate.promise);

    const first = refreshAnimeCovers(rawDb, {}, fake.deps);

    await flush();

    const joined = refreshAnimeCovers(rawDb, {}, fake.deps);

    gate.resolve({ kind: 'absent' });

    const [firstSummary, joinedSummary] = await Promise.all([first, joined]);

    expect(joinedSummary).toBe(firstSummary);
    expect(fake.deps.storage.readManifest).toHaveBeenCalledTimes(1);
    expect(fake.deps.source.getAnimeCover).toHaveBeenCalledTimes(1);
  });

  it('queues a forced refresh as its own pass behind the one running, never joining it', async () => {
    const fake = buildFakeDeps({ manifest: MANIFEST, files: ['a1.jpg'], active: ['a1'] });
    const gate = createDeferred<{ kind: 'absent' }>();

    (fake.deps.source.getAnimeCover as jest.Mock).mockImplementationOnce(() => gate.promise);

    const first = refreshAnimeCovers(rawDb, {}, fake.deps);

    await flush();

    const forced = refreshAnimeCovers(rawDb, { force: true }, fake.deps);

    await flush();

    expect(fake.deps.storage.readManifest).toHaveBeenCalledTimes(1);

    gate.resolve({ kind: 'absent' });
    await Promise.all([first, forced]);

    expect(fake.deps.storage.readManifest).toHaveBeenCalledTimes(2);
    expect(fake.deps.source.getAnimeCover).toHaveBeenCalledTimes(2);
  });

  it('a later unforced caller joins the forced pass, the newest tracked one', async () => {
    const fake = buildFakeDeps({ manifest: MANIFEST, files: ['a1.jpg'], active: ['a1'] });
    const gate = createDeferred<{ kind: 'absent' }>();

    (fake.deps.source.getAnimeCover as jest.Mock).mockImplementationOnce(() => gate.promise);

    const first = refreshAnimeCovers(rawDb, {}, fake.deps);

    await flush();

    const forced = refreshAnimeCovers(rawDb, { force: true }, fake.deps);
    const joiner = refreshAnimeCovers(rawDb, {}, fake.deps);

    expect(joiner).toBe(forced);

    gate.resolve({ kind: 'absent' });
    await Promise.all([first, forced, joiner]);
  });
});
