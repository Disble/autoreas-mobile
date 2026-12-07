/**
 * Exercises the expo-file-system-backed I/O functions against an in-memory fake of the
 * `File`/`Directory`/`Paths` surface. `jest-expo` does not mock `expo-file-system` (confirmed:
 * no mock under `node_modules/jest-expo` and none registered in `jest.setup.ts`), so this file
 * mocks it inline rather than relying on any shared/global double.
 *
 * Everything the factory below touches is declared INSIDE the factory: `jest.mock` factories are
 * hoisted above this file's imports, so a module-scope variable referenced from inside one would
 * be read before its own initializer runs. The store and directory set are exposed back out as
 * `__mockStore` / `__mockCreatedDirectories` so the tests below can seed and reset them.
 */
jest.mock('expo-file-system', () => {
  const store = new Map<string, { content: string | Uint8Array }>();
  const createdDirectories = new Set<string>();

  function joinUri(parent: { uri: string }, segment: string): string {
    return `${parent.uri}/${segment}`;
  }

  class MockFile {
    uri: string;

    constructor(parent: { uri: string }, segment: string) {
      this.uri = joinUri(parent, segment);
    }

    get exists(): boolean {
      return store.has(this.uri);
    }

    get name(): string {
      return this.uri.split('/').pop() as string;
    }

    create(): void {
      if (!store.has(this.uri)) {
        store.set(this.uri, { content: '' });
      }
    }

    write(content: string | Uint8Array): void {
      store.set(this.uri, { content });
    }

    async text(): Promise<string> {
      const entry = store.get(this.uri);
      if (!entry) {
        throw new Error(`MockFile: ${this.uri} does not exist`);
      }
      return typeof entry.content === 'string'
        ? entry.content
        : Buffer.from(entry.content).toString('utf8');
    }

    delete(): void {
      store.delete(this.uri);
    }

    move(destination: MockFile): void {
      const entry = store.get(this.uri);
      if (entry) {
        store.delete(this.uri);
        store.set(destination.uri, entry);
      }
      this.uri = destination.uri;
    }
  }

  class MockDirectory {
    uri: string;

    constructor(parent: { uri: string }, segment?: string) {
      this.uri = segment === undefined ? parent.uri : joinUri(parent, segment);
    }

    get exists(): boolean {
      return createdDirectories.has(this.uri);
    }

    create(): void {
      createdDirectories.add(this.uri);
    }

    list(): MockFile[] {
      const prefix = `${this.uri}/`;
      return Array.from(store.keys())
        .filter((uri) => uri.startsWith(prefix) && !uri.slice(prefix.length).includes('/'))
        .map((uri) => new MockFile({ uri: this.uri }, uri.slice(prefix.length)));
    }
  }

  const documentDirectory = { uri: 'file:///document' };

  return {
    __esModule: true,
    Paths: { document: documentDirectory },
    Directory: MockDirectory,
    File: MockFile,
    __mockStore: store,
    __mockCreatedDirectories: createdDirectories,
  };
});

// eslint-disable-next-line import/first -- the mock above must be registered before these imports resolve.
import * as ExpoFileSystemMock from 'expo-file-system';
// eslint-disable-next-line import/first
import {
  adoptCoverInboxImage,
  coverFileExists,
  deleteCoverFile,
  discardCoverInboxEntry,
  discardImagelessCoverInboxSidecars,
  getCoverFileUri,
  getCoverInboxImageUri,
  listCoverInboxEntries,
  listCoverFileNames,
  readCoverManifest,
  writeCoverImage,
  writeCoverManifest,
} from '../../../../src/infrastructure/cover-files/cover-files.helpers';

/** Typed view of the mock module's extra exports (the in-memory store and directory set). */
const mockModule = ExpoFileSystemMock as unknown as {
  __mockStore: Map<string, { content: string | Uint8Array }>;
  __mockCreatedDirectories: Set<string>;
};
/** The mocked `expo-file-system`'s in-memory file store, shared across every test in this file. */
const store = mockModule.__mockStore;
/** The mocked `expo-file-system`'s in-memory set of created directories. */
const createdDirectories = mockModule.__mockCreatedDirectories;

describe('cover-files I/O', () => {
  beforeEach(() => {
    store.clear();
    createdDirectories.clear();
  });

  describe('readCoverManifest', () => {
    const MANIFEST_URI = 'file:///document/covers/manifest.json';
    const TEMP_URI = 'file:///document/covers/manifest.json.tmp';
    const validManifest = {
      version: 1,
      entries: {
        a1: {
          status: 'image',
          fileName: 'a1-x.jpg',
          etag: '"x"',
          checkedAt: 1,
          nextAttemptAt: 2,
          failureCount: 0,
          sourceKey: null,
        },
      },
    };

    it('reports `missing` when neither the manifest nor its temp file exists', async () => {
      await expect(readCoverManifest()).resolves.toEqual({ kind: 'missing' });
    });

    it('reports `read` with the parsed manifest', async () => {
      store.set(MANIFEST_URI, { content: JSON.stringify(validManifest) });

      await expect(readCoverManifest()).resolves.toEqual({ kind: 'read', manifest: validManifest });
    });

    it('falls back to the temp file when the manifest is missing', async () => {
      store.set(TEMP_URI, { content: JSON.stringify(validManifest) });

      await expect(readCoverManifest()).resolves.toEqual({ kind: 'read', manifest: validManifest });
    });

    it('does not fall back to the temp file when the manifest exists but is corrupt', async () => {
      store.set(MANIFEST_URI, { content: '{not json' });
      store.set(TEMP_URI, { content: JSON.stringify(validManifest) });

      await expect(readCoverManifest()).resolves.toMatchObject({ kind: 'failed', reason: 'invalid_json' });
    });

    it('reports `failed` with `invalid_json` for text that is not JSON', async () => {
      store.set(MANIFEST_URI, { content: '{not json' });

      const result = await readCoverManifest();

      expect(result).toMatchObject({ kind: 'failed', reason: 'invalid_json' });
      expect((result as { error: unknown }).error).toBeInstanceOf(Error);
    });

    it('reports `failed` with `schema_invalid` for JSON of the wrong shape or version', async () => {
      store.set(MANIFEST_URI, { content: JSON.stringify({ version: 2, entries: {} }) });

      await expect(readCoverManifest()).resolves.toMatchObject({ kind: 'failed', reason: 'schema_invalid' });
    });

    it('reports `failed` with `schema_invalid` for an entry without a sourceKey', async () => {
      const { sourceKey: _omitted, ...withoutSourceKey } = validManifest.entries.a1;

      store.set(MANIFEST_URI, {
        content: JSON.stringify({ version: 1, entries: { a1: withoutSourceKey } }),
      });

      await expect(readCoverManifest()).resolves.toMatchObject({ kind: 'failed', reason: 'schema_invalid' });
    });

    it('reports `failed` with `unreadable` when the file cannot be read, and never as an empty manifest', async () => {
      store.set(MANIFEST_URI, { content: JSON.stringify(validManifest) });
      const textSpy = jest
        .spyOn(ExpoFileSystemMock.File.prototype, 'text')
        .mockRejectedValueOnce(new Error('EIO'));

      try {
        await expect(readCoverManifest()).resolves.toMatchObject({ kind: 'failed', reason: 'unreadable' });
      } finally {
        textSpy.mockRestore();
      }
    });
  });

  describe('writeCoverManifest', () => {
    it('writes via a temp file and moves it over the real manifest, leaving no temp file behind', async () => {
      await writeCoverManifest({ version: 1, entries: {} });

      expect(store.has('file:///document/covers/manifest.json')).toBe(true);
      expect(store.has('file:///document/covers/manifest.json.tmp')).toBe(false);
    });

    it('creates the covers directory if it does not exist yet', async () => {
      expect(createdDirectories.has('file:///document/covers')).toBe(false);

      await writeCoverManifest({ version: 1, entries: {} });

      expect(createdDirectories.has('file:///document/covers')).toBe(true);
    });

    it('overwrites a previously written manifest', async () => {
      await writeCoverManifest({
        version: 1,
        entries: {
          a1: {
            status: 'absent',
            fileName: null,
            etag: null,
            checkedAt: 1,
            nextAttemptAt: 2,
            failureCount: 0,
            sourceKey: null,
          },
        },
      });
      await writeCoverManifest({ version: 1, entries: {} });

      await expect(readCoverManifest()).resolves.toEqual({ kind: 'read', manifest: { version: 1, entries: {} } });
    });
  });

  describe('writeCoverImage / coverFileExists / deleteCoverFile / listCoverFileNames / getCoverFileUri', () => {
    it('writes bytes and returns a file:// URI', async () => {
      const uri = await writeCoverImage('anime-1-abc.jpg', new Uint8Array([1, 2, 3]));

      expect(uri).toBe('file:///document/covers/anime-1-abc.jpg');
      expect(await coverFileExists('anime-1-abc.jpg')).toBe(true);
    });

    it('reports a missing file as not existing', async () => {
      expect(await coverFileExists('does-not-exist.jpg')).toBe(false);
    });

    it('deletes an existing file', async () => {
      await writeCoverImage('anime-1-abc.jpg', new Uint8Array([1]));

      await deleteCoverFile('anime-1-abc.jpg');

      expect(await coverFileExists('anime-1-abc.jpg')).toBe(false);
    });

    it('ignores deleting a file that does not exist', async () => {
      await expect(deleteCoverFile('does-not-exist.jpg')).resolves.toBeUndefined();
    });

    it('lists only JPEG files, never the manifest', async () => {
      await writeCoverImage('anime-1-abc.jpg', new Uint8Array([1]));
      await writeCoverImage('anime-2-def.jpg', new Uint8Array([2]));
      await writeCoverManifest({ version: 1, entries: {} });

      const names = await listCoverFileNames();

      expect(names.slice().sort()).toEqual(['anime-1-abc.jpg', 'anime-2-def.jpg']);
    });

    it('resolves a file URI without touching disk', () => {
      expect(getCoverFileUri('anime-1-abc.jpg')).toBe('file:///document/covers/anime-1-abc.jpg');
    });
  });
  describe('cover inbox', () => {
    const INBOX = 'file:///document/covers-inbox';
    const sidecar = {
      version: 1,
      animeId: 'a/1',
      imageFileName: 'a_002f1.jpg',
      etag: '"e"',
      sourceKey: '/c/a.jpg',
      fetchedAt: 5,
    };

    it('lists nothing when the native sync never wrote an inbox', async () => {
      expect(await listCoverInboxEntries()).toEqual([]);
    });

    it('lists each valid sidecar with the file it came from, ignoring images', async () => {
      createdDirectories.add(INBOX);
      store.set(`${INBOX}/a_002f1.json`, { content: JSON.stringify(sidecar) });
      store.set(`${INBOX}/a_002f1.jpg`, { content: new Uint8Array([1]) });

      expect(await listCoverInboxEntries()).toEqual([
        {
          animeId: 'a/1',
          imageFileName: 'a_002f1.jpg',
          etag: '"e"',
          sourceKey: '/c/a.jpg',
          fetchedAt: 5,
          sidecarFileName: 'a_002f1.json',
        },
      ]);
    });

    it('skips, and never deletes, a sidecar whose image is gone', async () => {
      createdDirectories.add(INBOX);
      store.set(`${INBOX}/a_002f1.json`, { content: JSON.stringify(sidecar) });

      expect(await listCoverInboxEntries()).toEqual([]);
      expect(store.has(`${INBOX}/a_002f1.json`)).toBe(true);
    });

    it('removes only the sidecars whose image is gone, and keeps whole pairs and unreadable sidecars', async () => {
      createdDirectories.add(INBOX);
      store.set(`${INBOX}/a_002f1.json`, { content: JSON.stringify(sidecar) });
      store.set(`${INBOX}/a_002f1.jpg`, { content: new Uint8Array([1]) });
      store.set(`${INBOX}/gone.json`, { content: JSON.stringify({ ...sidecar, imageFileName: 'gone.jpg' }) });
      store.set(`${INBOX}/broken.json`, { content: '{' });

      await discardImagelessCoverInboxSidecars();

      expect([...store.keys()].filter((key) => key.startsWith(`${INBOX}/`)).sort()).toEqual([
        `${INBOX}/a_002f1.jpg`,
        `${INBOX}/a_002f1.json`,
        `${INBOX}/broken.json`,
      ]);
    });

    it('removes nothing when there is no inbox directory', async () => {
      await expect(discardImagelessCoverInboxSidecars()).resolves.toBeUndefined();
    });

    it('skips, and never deletes, a sidecar it cannot use', async () => {
      createdDirectories.add(INBOX);
      store.set(`${INBOX}/a_002f1.json`, { content: JSON.stringify(sidecar) });
      store.set(`${INBOX}/a_002f1.jpg`, { content: new Uint8Array([1]) });
      store.set(`${INBOX}/broken.json`, { content: '{' });
      store.set(`${INBOX}/old.json`, { content: JSON.stringify({ ...sidecar, version: 2 }) });

      const entries = await listCoverInboxEntries();

      expect(entries.map((entry) => entry.sidecarFileName)).toEqual(['a_002f1.json']);
      expect(store.has(`${INBOX}/broken.json`)).toBe(true);
      expect(store.has(`${INBOX}/old.json`)).toBe(true);
    });

    it('resolves the file URI of an inbox image without touching disk', () => {
      expect(getCoverInboxImageUri('a_002f1.jpg')).toBe(`${INBOX}/a_002f1.jpg`);
      expect(store.size).toBe(0);
    });

    it('moves an inbox image into covers under its new name, replacing a stale file there', async () => {
      store.set(`${INBOX}/a1.jpg`, { content: new Uint8Array([7]) });
      store.set('file:///document/covers/a1-e.jpg', { content: new Uint8Array([1]) });

      await expect(adoptCoverInboxImage('a1.jpg', 'a1-e.jpg')).resolves.toBe(true);

      expect(store.has(`${INBOX}/a1.jpg`)).toBe(false);
      expect(store.get('file:///document/covers/a1-e.jpg')?.content).toEqual(new Uint8Array([7]));
      expect(createdDirectories.has('file:///document/covers')).toBe(true);
    });

    it('adopts nothing when the inbox image is gone', async () => {
      await expect(adoptCoverInboxImage('a1.jpg', 'a1-e.jpg')).resolves.toBe(false);
      expect(store.has('file:///document/covers/a1-e.jpg')).toBe(false);
    });

    it('discards both files of a pair, and a half-gone pair without failing', async () => {
      store.set(`${INBOX}/a1.json`, { content: '{}' });
      store.set(`${INBOX}/a1.jpg`, { content: new Uint8Array([1]) });
      const entry = {
        animeId: 'a1',
        imageFileName: 'a1.jpg',
        etag: null,
        sourceKey: null,
        fetchedAt: 1,
        sidecarFileName: 'a1.json',
      };

      await discardCoverInboxEntry(entry);
      await discardCoverInboxEntry(entry);

      expect(store.size).toBe(0);
    });
  });
});
