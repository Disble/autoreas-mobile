import { waitForSyncIdle } from "../../../../src/features/app-update/app-update-wait-sync.helpers";
import type { WaitForSyncIdleDeps } from "../../../../src/features/app-update/app-update.types";

/** Builds controllable deps: a mutable syncing flag, manual listeners and a manual timer. */
function createDeps(initiallySyncing: boolean) {
  let syncing = initiallySyncing;
  const listeners = new Set<() => void>();
  const timers: { callback: () => void; ms: number; cleared: boolean }[] = [];
  const deps: WaitForSyncIdleDeps = {
    isSyncing: () => syncing,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setTimer: (callback, ms) => {
      const timer = { callback, ms, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimer: (handle) => {
      (handle as { cleared: boolean }).cleared = true;
    },
    capMs: 120_000,
  };

  return {
    deps,
    listeners,
    timers,
    finishSync() {
      syncing = false;
      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
}

describe("waitForSyncIdle", () => {
  it("resolves at once when no sync is running, without arming a timer", async () => {
    const { deps, timers } = createDeps(false);
    await expect(waitForSyncIdle(deps)).resolves.toBeUndefined();
    expect(timers).toHaveLength(0);
  });

  it("waits while syncing and resolves when the sync ends, clearing timer and listener", async () => {
    const { deps, timers, listeners, finishSync } = createDeps(true);
    let resolved = false;
    const pending = waitForSyncIdle(deps).then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(resolved).toBe(false);
    expect(timers[0].ms).toBe(120_000);

    finishSync();
    await pending;

    expect(resolved).toBe(true);
    expect(timers[0].cleared).toBe(true);
    expect(listeners.size).toBe(0);
  });

  it("resolves when the cap expires even if the sync never ends", async () => {
    const { deps, timers, listeners } = createDeps(true);
    const pending = waitForSyncIdle(deps);

    timers[0].callback();
    await expect(pending).resolves.toBeUndefined();
    expect(listeners.size).toBe(0);
  });

  it("ignores listener calls while still syncing", async () => {
    const { deps, listeners } = createDeps(true);
    let resolved = false;
    void waitForSyncIdle(deps).then(() => {
      resolved = true;
    });

    for (const listener of [...listeners]) {
      listener();
    }
    await Promise.resolve();
    expect(resolved).toBe(false);
  });
});
