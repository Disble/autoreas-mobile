import type { WaitForSyncIdleDeps } from "./app-update.types";

/**
 * Resolves when no sync is running or when the cap expires, whichever comes first. The caller
 * installs either way: a stuck sync must never keep an update from being installed.
 */
export function waitForSyncIdle(
  deps: Readonly<WaitForSyncIdleDeps>,
): Promise<void> {
  if (!deps.isSyncing()) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    let unsubscribe: () => void = () => undefined;
    let timer: unknown = null;

    const finish = () => {
      unsubscribe();
      if (timer !== null) {
        deps.clearTimer(timer);
      }
      resolve();
    };

    unsubscribe = deps.subscribe(() => {
      if (!deps.isSyncing()) {
        finish();
      }
    });
    timer = deps.setTimer(finish, deps.capMs);
  });
}
