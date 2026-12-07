import { useEffect } from 'react';
import { useOptionalSQLiteContext } from '../../../../infrastructure/db/native-runtime/native-runtime.helpers';
import { getSyncConnectionSnapshot, subscribeSyncConnection } from '../../../sync';
import type { SyncBridgeContact } from '../../../sync';
import {
  evaluateBridgeContact,
  startAnimeCoversLoadOnce,
  startAnimeCoversRefresh,
} from '../../anime-covers-runtime.helpers';

/**
 * Runs the covers feature for the life of the app: the load once per process as soon as the database
 * is available, and one refresh for each NEW Bridge contact that reached the Bridge, taken from the
 * connection snapshot sync publishes. A contact that did not reach it, a WebSocket drop, a foreground
 * return and a connectivity change start nothing. Sync neither imports nor calls this feature.
 */
export function useAnimeCoversRuntime(): void {
  // 1. Refs

  // 2. State

  // 3. Context/3rd Party Hooks
  const rawDb = useOptionalSQLiteContext();

  // 4. Queries/Mutations

  // 5. Derived State

  // 6. Callbacks

  // 7. Effects
  useEffect(() => {
    if (!rawDb) {
      return undefined;
    }

    // The load is queued before any refresh, so a refresh never runs ahead of the first read.
    startAnimeCoversLoadOnce();

    let lastHandled: SyncBridgeContact | null = null;
    const handleSnapshot = () => {
      const decision = evaluateBridgeContact(lastHandled, getSyncConnectionSnapshot().bridgeContact);

      lastHandled = decision.handled;

      if (decision.refresh && decision.handled) {
        startAnimeCoversRefresh(rawDb, decision.handled);
      }
    };

    handleSnapshot();

    return subscribeSyncConnection(handleSnapshot);
  }, [rawDb]);
}
