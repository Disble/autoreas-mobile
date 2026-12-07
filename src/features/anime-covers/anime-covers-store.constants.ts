import { create } from 'zustand';
import type { AnimeCoversState } from './anime-covers.types';

/**
 * What the cards show. State only, deliberately without actions: the single function allowed to
 * change it is `publishAnimeCovers`, so there is exactly one place that decides what is on screen.
 * Ephemeral: it is rebuilt from disk on every launch.
 */
export const useAnimeCoversStore = create<AnimeCoversState>(() => ({
  status: 'not_loaded',
  coverUriByAnimeId: {},
}));
