import { useAnimeCoversRuntime } from './use-anime-covers-runtime';

/** Mounts the covers runtime (load once, refresh on Bridge contact). Renders nothing. */
export function AnimeCoversRuntime(): null {
  useAnimeCoversRuntime();

  return null;
}
