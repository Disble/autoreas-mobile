import type { AnimeCoversForceState, AnimeCoversRuntimeState } from './anime-covers.types';

/** Mutable process state of the runtime: the load starts once per app process, never again. */
export const animeCoversRuntimeState: AnimeCoversRuntimeState = { loadStarted: false };

/** Mutable process state of the manual-refresh mark; only `anime-covers-force.helpers.ts` touches it. */
export const animeCoversForceState: AnimeCoversForceState = { markedAt: null };
