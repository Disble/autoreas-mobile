import { bridgeClient } from '../../infrastructure/api/bridge-client/bridge-client-instance.constants';
import {
  adoptCoverInboxImage,
  coverFileExists,
  deleteCoverFile,
  discardCoverInboxEntry,
  discardImagelessCoverInboxSidecars,
  getCoverFileUri,
  getCoverInboxImageUri,
  listCoverFileNames,
  listCoverInboxEntries,
  normalizeCoverSourceKey,
  readCoverManifest,
  writeCoverImage,
  writeCoverManifest,
} from '../../infrastructure/cover-files/cover-files.helpers';
import { getBridgeConfigSnapshot } from '../../infrastructure/db/client/client.helpers';
import { ANIME_COVERS_LOG_PREFIX } from './anime-covers.constants';
import type { AnimeCoversDependencies } from './anime-covers.types';

/**
 * Production wiring of the ports: the `expo-file-system` disk adapter (covers directory and native
 * inbox), the real Bridge client, a plain read of the active animes and their cover sources (reads
 * never need `withLocalWrite`), the system clock and the failure recorder.
 *
 * The failure recorder is a prefixed `console.warn`. The diagnostics channels that exist today do not
 * fit: `chapter-action-diagnostics` has a closed chapter-gesture vocabulary and the sync diagnostics
 * outbox only carries `kind`s the Bridge accepts; neither has a place for a cover failure.
 */
export const DEFAULT_ANIME_COVERS_DEPENDENCIES: AnimeCoversDependencies = {
  storage: {
    readManifest: readCoverManifest,
    writeManifest: writeCoverManifest,
    writeImage: writeCoverImage,
    deleteFile: deleteCoverFile,
    listFileNames: listCoverFileNames,
    fileExists: coverFileExists,
    fileUri: getCoverFileUri,
  },
  inbox: {
    list: listCoverInboxEntries,
    imageUri: getCoverInboxImageUri,
    adopt: adoptCoverInboxImage,
    discard: discardCoverInboxEntry,
    discardImageless: discardImagelessCoverInboxSidecars,
  },
  source: bridgeClient,
  config: {
    getBridgeConfigSnapshot,
    readActiveAnimeCoverSources: async (rawDb) => {
      const rows = await rawDb.getAllAsync<{ _id: string; portada: string | null }>(
        'SELECT _id, portada FROM animes WHERE activo = 1',
      );

      return rows.map((row) => ({ animeId: row._id, sourceKey: normalizeCoverSourceKey(row.portada) }));
    },
  },
  clock: { now: Date.now },
  failures: {
    record: (failure) => {
      console.warn(ANIME_COVERS_LOG_PREFIX, failure.stage, failure.source, failure.reason, failure.error);
    },
  },
};
