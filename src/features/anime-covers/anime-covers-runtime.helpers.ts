import type { SQLiteDatabase } from 'expo-sqlite';
import type { SyncBridgeContact } from '../sync';
import { consumeForcedRefresh } from './anime-covers-force.helpers';
import { loadAnimeCovers } from './anime-covers-load.helpers';
import { refreshAnimeCovers } from './anime-covers-refresh.helpers';
import { animeCoversForceState, animeCoversRuntimeState } from './anime-covers-runtime.constants';
import type { BridgeContactDecision } from './anime-covers.types';

/**
 * Decides whether a sync connection snapshot's contact starts a refresh. Only a contact that is NEW
 * (a different object than the last one handled) and reached the Bridge does; a contact that did not
 * reach it, a repeat of the same one, or no contact start nothing.
 */
export function evaluateBridgeContact(
  lastHandled: SyncBridgeContact | null,
  contact: SyncBridgeContact | null,
): BridgeContactDecision {
  if (contact === null || contact === lastHandled) {
    return { handled: lastHandled, refresh: false };
  }

  return { handled: contact, refresh: contact.reached };
}

/** Starts the one load of this app process the first time it is called; later calls do nothing. */
export function startAnimeCoversLoadOnce(): void {
  if (animeCoversRuntimeState.loadStarted) {
    return;
  }

  animeCoversRuntimeState.loadStarted = true;
  void loadAnimeCovers();
}

/** Starts one refresh for a contact that reached the Bridge, forced when a manual sync asked for it. Never awaited. */
export function startAnimeCoversRefresh(rawDb: SQLiteDatabase, contact: SyncBridgeContact): void {
  void refreshAnimeCovers(rawDb, { force: consumeForcedRefresh(contact.at) });
}

/** Resets the process state. Test-only: a real process never resets it. */
export function resetAnimeCoversRuntimeForTests(): void {
  animeCoversRuntimeState.loadStarted = false;
  animeCoversForceState.markedAt = null;
}
