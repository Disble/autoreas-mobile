import { useAnimeCoversStore } from './anime-covers-store.constants';

/**
 * Returns the local cover URI for one anime, or `null` when there is none to show. Each card
 * subscribes to its own entry only, so a change to another anime's cover (or to the load status)
 * does not re-render it.
 */
export function useAnimeCover(animeId: string): string | null {
  // 1. Refs

  // 2. State

  // 3. Context/3rd Party Hooks
  const coverUri = useAnimeCoversStore((state) => state.coverUriByAnimeId[animeId] ?? null);

  // 4. Queries/Mutations

  // 5. Derived State

  // 6. Callbacks

  // 7. Effects

  return coverUri;
}
