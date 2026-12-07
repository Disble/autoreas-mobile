import type { CoverManifestEntry } from '../../infrastructure/cover-files';
import type { CoverStoragePort } from './anime-covers.types';

/** Returns the names of the files the given entries point at that exist in `covers/`. Read-only. */
export async function findExistingFileNames(
  storage: Pick<CoverStoragePort, 'fileExists'>,
  entries: Readonly<Record<string, CoverManifestEntry>>,
): Promise<ReadonlySet<string>> {
  const fileNames = Array.from(
    new Set(
      Object.values(entries)
        .map((entry) => entry.fileName)
        .filter((fileName): fileName is string => fileName !== null),
    ),
  );
  const exists = await Promise.all(fileNames.map((fileName) => storage.fileExists(fileName)));

  return new Set(fileNames.filter((_, index) => exists[index]));
}
