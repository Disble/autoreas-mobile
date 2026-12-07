import { BridgeUnreachableError } from '../../../../src/infrastructure/api/bridge-client/bridge-client.errors';
import type { BridgeAnimeCoverResult } from '../../../../src/infrastructure/api';
import type {
  CoverInboxEntry,
  CoverManifest,
  CoverManifestEntry,
  CoverManifestReadResult,
} from '../../../../src/infrastructure/cover-files';
import type {
  AnimeCoversDependencies,
  AnimeCoversFailure,
} from '../../../../src/features/anime-covers/anime-covers.types';
import { NOW } from './anime-covers-test.constants';

/** A promise plus its external resolve, for tests that hold a Bridge call open. */
export function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });

  return { promise, resolve };
}

/** Builds one manifest entry fixture, overriding only the fields a case cares about. */
export function buildEntry(overrides: Partial<CoverManifestEntry> = {}): CoverManifestEntry {
  return {
    status: 'image',
    fileName: null,
    etag: null,
    checkedAt: null,
    nextAttemptAt: NOW - 1,
    failureCount: 0,
    sourceKey: null,
    ...overrides,
  };
}

/** Builds one inbox pair fixture. */
export function buildInboxEntry(overrides: Partial<CoverInboxEntry> = {}): CoverInboxEntry {
  const animeId = overrides.animeId ?? 'a1';

  return {
    animeId,
    imageFileName: `${animeId}-bg.jpg`,
    etag: null,
    sourceKey: null,
    fetchedAt: 10,
    sidecarFileName: `${animeId}-bg.json`,
    ...overrides,
  };
}

/** Builds `readActiveAnimeCoverSources` fixtures from plain ids, each with its own distinct `sourceKey`. */
function toSources(animeIds: readonly string[]) {
  return animeIds.map((animeId) => ({ animeId, sourceKey: `source-${animeId}` }));
}

/** What `buildFakeDeps` starts with on "disk". */
export interface FakeDiskInit {
  /** The manifest read result; a plain manifest means `read`. Defaults to `missing`. */
  readonly manifest?: CoverManifest | CoverManifestReadResult;
  readonly files?: readonly string[];
  readonly inbox?: readonly CoverInboxEntry[];
  readonly inboxImages?: readonly string[];
  readonly active?: readonly string[];
}

/** Normalizes a manifest or a ready-made read result into a read result. */
function toReadResult(manifest: FakeDiskInit['manifest']): CoverManifestReadResult {
  if (!manifest) {
    return { kind: 'missing' };
  }

  return 'kind' in manifest ? manifest : { kind: 'read', manifest };
}

/**
 * Builds fake `AnimeCoversDependencies` backed by an in-memory disk. Every storage and inbox call
 * is appended to `callLog` in order, so a test can assert what happened and in which order; the
 * mutating calls are also named in `mutations`.
 */
export function buildFakeDeps(init: FakeDiskInit = {}, overrides: Partial<AnimeCoversDependencies> = {}) {
  let manifestResult = toReadResult(init.manifest);
  const files = new Set<string>(init.files ?? []);
  const inboxImages = new Set<string>(init.inboxImages ?? (init.inbox ?? []).map((entry) => entry.imageFileName));
  let inboxEntries = [...(init.inbox ?? [])];
  const callLog: string[] = [];
  const failures: AnimeCoversFailure[] = [];
  const writtenManifests: CoverManifest[] = [];
  const log = (call: string) => {
    callLog.push(call);
  };

  const deps: AnimeCoversDependencies = {
    storage: {
      readManifest: jest.fn(async () => {
        log('readManifest');
        return manifestResult;
      }),
      writeManifest: jest.fn(async (manifest: CoverManifest) => {
        log('writeManifest');
        writtenManifests.push(manifest);
        manifestResult = { kind: 'read', manifest };
      }),
      writeImage: jest.fn(async (fileName: string) => {
        log(`writeImage:${fileName}`);
        files.add(fileName);
        return `file:///covers/${fileName}`;
      }),
      deleteFile: jest.fn(async (fileName: string) => {
        log(`deleteFile:${fileName}`);
        files.delete(fileName);
      }),
      listFileNames: jest.fn(async () => Array.from(files)),
      fileExists: jest.fn(async (fileName: string) => files.has(fileName)),
      fileUri: jest.fn((fileName: string) => `file:///covers/${fileName}`),
    },
    inbox: {
      list: jest.fn(async () => inboxEntries),
      imageUri: jest.fn((fileName: string) => `file:///covers-inbox/${fileName}`),
      adopt: jest.fn(async (imageFileName: string, fileName: string) => {
        log(`adopt:${imageFileName}->${fileName}`);

        if (!inboxImages.has(imageFileName)) {
          return false;
        }

        inboxImages.delete(imageFileName);
        files.add(fileName);

        return true;
      }),
      discard: jest.fn(async (entry: CoverInboxEntry) => {
        log(`discard:${entry.sidecarFileName}`);
        inboxEntries = inboxEntries.filter((candidate) => candidate.sidecarFileName !== entry.sidecarFileName);
      }),
      discardImageless: jest.fn(async () => {
        log('discardImageless');
      }),
    },
    source: {
      getAnimeCover: jest.fn(async () => ({ kind: 'absent' }) as BridgeAnimeCoverResult),
    },
    config: {
      getBridgeConfigSnapshot: jest.fn(async () => ({
        id: 1,
        ip: '192.168.0.10',
        port: 8080,
        token: 'token-1',
        deviceId: null,
        deviceName: null,
        lastChangelogId: 0,
        isSyncTelemetryEnabled: true,
        seasonMode: false,
      })),
      readActiveAnimeCoverSources: jest.fn(async () => toSources(init.active ?? [])),
    },
    clock: { now: () => NOW },
    failures: { record: jest.fn((failure: AnimeCoversFailure) => void failures.push(failure)) },
    ...overrides,
  };

  const isMutation = (call: string) =>
    /^(writeManifest|writeImage|deleteFile|adopt|discard)/.test(call);

  return {
    deps,
    files,
    callLog,
    failures,
    writtenManifests,
    mutations: () => callLog.filter(isMutation),
    getManifestResult: () => manifestResult,
  };
}

/** Builds a Bridge `image` answer. */
export function imageAnswer(etag: string | null = '"e1"'): BridgeAnimeCoverResult {
  return { kind: 'image', bytes: new Uint8Array([1, 2, 3]), etag };
}

/** Scripts `getAnimeCover` per anime id; an unscripted anime answers `absent`. */
export function scriptBridge(
  fake: ReturnType<typeof buildFakeDeps>,
  answers: Record<string, BridgeAnimeCoverResult | Error>,
) {
  (fake.deps.source.getAnimeCover as jest.Mock).mockImplementation(async (_connection, animeId: string) => {
    const answer = answers[animeId] ?? ({ kind: 'absent' } as BridgeAnimeCoverResult);

    if (answer instanceof Error) {
      throw answer;
    }

    return answer;
  });
}

/** An inbox pair the fold adopts as is: fresh and for the anime's current source, so the pass does not ask for it. */
export const foldable = (animeId: string, extra: Partial<CoverInboxEntry> = {}) =>
  buildInboxEntry({ animeId, imageFileName: `${animeId}-bg.jpg`, etag: '"bg"', fetchedAt: NOW, sourceKey: `source-${animeId}`, ...extra });

/** Wraps entries into a v1 manifest. */
export const MANIFEST = (entries: Record<string, ReturnType<typeof buildEntry>>) => ({ version: 1 as const, entries });
/** An error the Bridge client classifies as unreachable. */
export const unreachable = () => new BridgeUnreachableError('http://bridge', new Error('down'));
