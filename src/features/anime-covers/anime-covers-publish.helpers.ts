import { useAnimeCoversStore } from './anime-covers-store.constants';
import type { AnimeCoversUpdate } from './anime-covers.types';

/**
 * The ONE function in the codebase that changes what the cards show (ADR 008 decision 3). Load and
 * refresh both end here. `loaded` replaces the cover map; `unavailable` changes only the status, so
 * a failed read never removes a cover that is already on screen.
 */
export function publishAnimeCovers(update: AnimeCoversUpdate): void {
  if (update.status === 'unavailable') {
    useAnimeCoversStore.setState({ status: 'unavailable' });
    return;
  }

  useAnimeCoversStore.setState({
    status: 'loaded',
    coverUriByAnimeId: update.coverUriByAnimeId,
  });
}
