import type { AnimeCoversLockState } from './anime-covers.types';

/**
 * Mutable module-level state of the serialization lock: the refresh pass currently tracked (for
 * joining) and the tail of the FIFO queue every use case chains off. Only
 * `anime-covers-lock.helpers.ts` reads or writes it.
 */
export const animeCoversLockState: AnimeCoversLockState = {
  inFlightRefresh: null,
  exclusiveTail: Promise.resolve(),
};
