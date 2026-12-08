import {
  getSyncConnectionSnapshot,
  subscribeSyncConnection,
} from "../sync/sync-connection-store";
import {
  APP_UPDATE_MANIFEST_URL,
  APP_UPDATE_SYNC_WAIT_CAP_MS,
} from "./app-update.constants";
import {
  decideOffer,
  isAppUpdateBusy,
  shouldAutoCheck,
} from "./app-update.helpers";
import {
  getAppUpdateState,
  patchAppUpdateState,
  replaceInstallStatusListener,
} from "./app-update.store";
import {
  getApkUpdater,
  subscribeDownloadProgress,
  subscribeInstallStatus,
} from "./app-update-native.helpers";
import { waitForSyncIdle } from "./app-update-wait-sync.helpers";
import type {
  ApkUpdaterModule,
  AppUpdateErrorReason,
  AppUpdateErrorStage,
  CheckForUpdateOptions,
  UpdateManifest,
  WaitForSyncIdleDeps,
} from "./app-update.types";

/** Collaborators of the sync wait, bound to the real sync store and the real timers. */
function createSyncWaitDeps(): WaitForSyncIdleDeps {
  return {
    isSyncing: () => getSyncConnectionSnapshot().kind === "syncing",
    subscribe: subscribeSyncConnection,
    setTimer: (callback, ms) => setTimeout(callback, ms),
    clearTimer: (handle) =>
      clearTimeout(handle as ReturnType<typeof setTimeout>),
    capMs: APP_UPDATE_SYNC_WAIT_CAP_MS,
  };
}

/** Publishes a failure of the given stage. */
function failWith(
  reason: AppUpdateErrorReason,
  stage: AppUpdateErrorStage,
): void {
  patchAppUpdateState({
    phase: "error",
    errorReason: reason,
    errorStage: stage,
    progress: null,
  });
}

/** Runs one check against the manifest URL. Never throws. */
export async function checkForUpdate(
  options: Readonly<CheckForUpdateOptions>,
): Promise<void> {
  const native = getApkUpdater();
  if (!native || isAppUpdateBusy(getAppUpdateState())) {
    return;
  }

  const now = options.now ?? Date.now();
  if (
    !options.isManual &&
    !shouldAutoCheck(native.getUpdaterState().lastCheckAt, now)
  ) {
    return;
  }

  patchAppUpdateState({
    phase: "checking",
    errorReason: null,
    errorStage: null,
  });

  try {
    await runCheck(native, options.isManual, now);
  } catch {
    settleCheckFailure(options.isManual, "unknown");
  }
}

/** Fetches the manifest and publishes the outcome. */
async function runCheck(
  native: ApkUpdaterModule,
  isManual: boolean,
  now: number,
): Promise<void> {
  const installed = native.getInstalledVersion();
  const result = await native.fetchManifest(APP_UPDATE_MANIFEST_URL);

  if (result.status === "error") {
    settleCheckFailure(isManual, result.reason);
    return;
  }

  native.recordCheck(now);

  if (result.status === "not_found") {
    settleCheckFailure(isManual, "not_found");
    return;
  }

  const offer = installed ? decideOffer(installed, result.manifest) : null;
  if (offer?.kind === "available") {
    patchAppUpdateState({
      phase: "available",
      installed,
      manifest: result.manifest,
      isImportant: offer.isImportant,
    });
    return;
  }

  patchAppUpdateState({
    phase: "up_to_date",
    installed,
    manifest: null,
    isImportant: false,
  });
}

/**
 * An automatic check fails silently and keeps an update already offered; a manual one shows the
 * reason.
 */
function settleCheckFailure(
  isManual: boolean,
  reason: AppUpdateErrorReason,
): void {
  if (isManual) {
    failWith(reason, "check");
    return;
  }

  patchAppUpdateState({
    phase: getAppUpdateState().manifest ? "available" : "idle",
  });
}

/** Starts the install-status listener for the late outcomes of the PackageInstaller session. */
function listenForInstallFailure(): void {
  replaceInstallStatusListener(
    subscribeInstallStatus((event) => {
      // pending_user_action keeps `installing`: Android shows its own confirmation.
      if (event.status !== "failure") {
        return;
      }

      replaceInstallStatusListener(null);
      failWith(event.reason ?? "unknown", "update");
    }),
  );
}

/** Downloads and verifies the APK with progress; returns its path or null after publishing a failure. */
async function downloadVerified(
  native: ApkUpdaterModule,
  manifest: UpdateManifest,
): Promise<string | null> {
  patchAppUpdateState({
    phase: "downloading",
    progress: null,
    errorReason: null,
    errorStage: null,
  });

  const removeProgress = subscribeDownloadProgress((event) => {
    patchAppUpdateState({
      progress: event,
      phase:
        event.totalBytes > 0 && event.downloadedBytes >= event.totalBytes
          ? "verifying"
          : "downloading",
    });
  });

  try {
    const result = await native.downloadAndVerify(manifest);
    if (result.status === "failed") {
      failWith(result.reason, "update");
      return null;
    }

    return result.path;
  } finally {
    removeProgress?.();
  }
}

/** Runs the steps after "Actualizar". Never throws. */
export async function startAppUpdate(): Promise<void> {
  const native = getApkUpdater();
  const { manifest } = getAppUpdateState();
  if (!native || !manifest || isAppUpdateBusy(getAppUpdateState())) {
    return;
  }

  try {
    if (!native.canRequestPackageInstalls()) {
      patchAppUpdateState({
        phase: "needs_permission",
        errorReason: null,
        errorStage: null,
      });
      return;
    }

    const path = await downloadVerified(native, manifest);
    if (path === null) {
      return;
    }

    const syncWaitDeps = createSyncWaitDeps();
    if (syncWaitDeps.isSyncing()) {
      patchAppUpdateState({ phase: "waiting_for_sync" });
    }
    await waitForSyncIdle(syncWaitDeps);

    patchAppUpdateState({ phase: "installing" });
    listenForInstallFailure();
    const installResult = await native.install(path, manifest.versionCode);
    if (installResult.status === "failed") {
      replaceInstallStatusListener(null);
      failWith(installResult.reason, "update");
    }
  } catch {
    failWith("unknown", "update");
  }
}

/** Opens the system setting where the user allows installs from this app. */
export async function requestInstallPermission(): Promise<void> {
  try {
    await getApkUpdater()?.openInstallPermissionSettings();
  } catch {
    failWith("unknown", "update");
  }
}

/** Back in the foreground: continues the update once the install permission has been granted. */
export async function recheckInstallPermission(): Promise<void> {
  if (getAppUpdateState().phase !== "needs_permission") {
    return;
  }

  if (getApkUpdater()?.canRequestPackageInstalls()) {
    await startAppUpdate();
  }
}

/** "Más tarde": hides the prompt for this app session; the Settings card still shows the update. */
export function dismissAppUpdatePrompt(): void {
  patchAppUpdateState({ isPromptDismissed: true });
}
