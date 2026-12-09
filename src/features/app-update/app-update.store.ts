import { INITIAL_APP_UPDATE_STATE } from "./app-update.constants";
import type { AppUpdateState } from "./app-update.types";

/** Current state; replaced on every change so `useSyncExternalStore` sees new snapshots. */
let state: AppUpdateState = INITIAL_APP_UPDATE_STATE;
/** Remover of the late install-status listener; kept until the install fails or a new run starts. */
let removeInstallStatusListener: (() => void) | null = null;
/** Subscribers notified on every state change. */
const listeners = new Set<() => void>();

/** Returns the current update state snapshot. */
export function getAppUpdateState(): AppUpdateState {
  return state;
}

/** Subscribes to update state changes (for `useSyncExternalStore`). */
export function subscribeAppUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Merges a patch into the state and notifies subscribers. */
export function patchAppUpdateState(patch: Partial<AppUpdateState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) {
    listener();
  }
}

/** Restores the initial state; tests only. */
export function resetAppUpdateStore(): void {
  replaceInstallStatusListener(null);
  state = INITIAL_APP_UPDATE_STATE;
  for (const listener of listeners) {
    listener();
  }
}

/** Replaces the late install-status listener, removing the previous one; pass null to only remove. */
export function replaceInstallStatusListener(
  remove: (() => void) | null,
): void {
  removeInstallStatusListener?.();
  removeInstallStatusListener = remove;
}
