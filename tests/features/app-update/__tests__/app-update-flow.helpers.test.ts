import { requireOptionalNativeModule } from "expo-modules-core";
import {
  APP_UPDATE_AUTO_CHECK_WINDOW_MS,
  APP_UPDATE_MANIFEST_URL,
} from "../../../../src/features/app-update/app-update.constants";
import {
  checkForUpdate,
  dismissAppUpdatePrompt,
  recheckInstallPermission,
  requestInstallPermission,
  startAppUpdate,
} from "../../../../src/features/app-update/app-update-flow.helpers";
import {
  getAppUpdateState,
  patchAppUpdateState,
  resetAppUpdateStore,
} from "../../../../src/features/app-update/app-update.store";
import type { UpdateManifest } from "../../../../src/features/app-update/app-update.types";
import {
  beginSyncConnectionAttempt,
  resetSyncConnectionStore,
} from "../../../../src/features/sync/sync-connection-store";

jest.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: jest.fn(),
}));

/** Test fixture `MANIFEST`, shared by the cases below. */
const MANIFEST: UpdateManifest = {
  versionName: "2.9.0",
  versionCode: 101,
  apkUrl:
    "https://github.com/Disble/autoreas-mobile/releases/download/v2.9.0/app.apk",
  apkSize: 10,
  apkSha256: "b".repeat(64),
  signingCertSha256: "a".repeat(64),
  minSupportedVersionCode: 0,
  notes: "Notas",
};

/** Test fixture `NOW`, shared by the cases below. */
const NOW = 100 * APP_UPDATE_AUTO_CHECK_WINDOW_MS;

/** Event listeners the fake module registered, by event name. */
let listeners: Record<string, (event: unknown) => void>;
/** Test fixture `removes`, shared by the cases below. */
let removes: jest.Mock[];
/** Test fixture `native`, shared by the cases below. */
let native: Record<string, jest.Mock>;

/** Builds a fake native module; every member is a jest mock with a happy-path default. */
function installNative(overrides: Record<string, jest.Mock> = {}): void {
  listeners = {};
  removes = [];
  native = {
    getInstalledVersion: jest.fn(() => ({
      packageName: "com.autoreas.mobile",
      versionName: "2.8.2",
      versionCode: 100,
      signingCertSha256: "a".repeat(64),
    })),
    getUpdaterState: jest.fn(() => ({
      lastCheckAt: null,
      highestVersionCodeSeen: 0,
    })),
    recordCheck: jest.fn(),
    fetchManifest: jest.fn(async () => ({ status: "ok", manifest: MANIFEST })),
    canRequestPackageInstalls: jest.fn(() => true),
    openInstallPermissionSettings: jest.fn(async () => undefined),
    downloadAndVerify: jest.fn(async () => ({
      status: "verified",
      path: "/cache/101.apk",
    })),
    install: jest.fn(async () => ({ status: "committed" })),
    addListener: jest.fn((name: string, cb: (event: unknown) => void) => {
      listeners[name] = cb;
      const remove = jest.fn();
      removes.push(remove);
      return { remove };
    }),
    ...overrides,
  };
  (requireOptionalNativeModule as jest.Mock).mockReturnValue(native);
}

beforeEach(() => {
  resetAppUpdateStore();
  resetSyncConnectionStore();
  installNative();
});

describe("checkForUpdate", () => {
  it("reads the manifest from the fixed URL, offers a newer version and records the check", async () => {
    await checkForUpdate({ isManual: false, now: NOW });

    expect(native.fetchManifest).toHaveBeenCalledWith(APP_UPDATE_MANIFEST_URL);
    expect(native.recordCheck).toHaveBeenCalledWith(NOW);
    expect(getAppUpdateState()).toMatchObject({
      phase: "available",
      manifest: MANIFEST,
      isImportant: false,
      installed: { versionCode: 100 },
    });
  });

  it("marks an important update", async () => {
    native.fetchManifest.mockResolvedValue({
      status: "ok",
      manifest: { ...MANIFEST, minSupportedVersionCode: 101 },
    });
    await checkForUpdate({ isManual: false, now: NOW });
    expect(getAppUpdateState().isImportant).toBe(true);
  });

  it("settles on up_to_date when the manifest is not newer", async () => {
    native.fetchManifest.mockResolvedValue({
      status: "ok",
      manifest: { ...MANIFEST, versionCode: 100 },
    });
    await checkForUpdate({ isManual: false, now: NOW });
    expect(getAppUpdateState().phase).toBe("up_to_date");
    expect(getAppUpdateState().manifest).toBeNull();
  });

  it("skips an automatic check inside the 6 h window but runs a manual one", async () => {
    native.getUpdaterState.mockReturnValue({
      lastCheckAt: NOW - 1000,
      highestVersionCodeSeen: 0,
    });

    await checkForUpdate({ isManual: false, now: NOW });
    expect(native.fetchManifest).not.toHaveBeenCalled();
    expect(getAppUpdateState().phase).toBe("idle");

    await checkForUpdate({ isManual: true, now: NOW });
    expect(native.fetchManifest).toHaveBeenCalledTimes(1);
  });

  it("stays silent on not_found and on errors for an automatic check", async () => {
    native.fetchManifest.mockResolvedValueOnce({ status: "not_found" });
    await checkForUpdate({ isManual: false, now: NOW });
    expect(getAppUpdateState()).toMatchObject({
      phase: "idle",
      errorReason: null,
    });

    native.fetchManifest.mockResolvedValueOnce({
      status: "error",
      reason: "network",
      message: "x",
    });
    await checkForUpdate({ isManual: false, now: NOW });
    expect(getAppUpdateState()).toMatchObject({
      phase: "idle",
      errorReason: null,
    });
  });

  it("keeps an offered update when a later automatic check fails", async () => {
    native.fetchManifest.mockResolvedValueOnce({ status: "ok", manifest: MANIFEST });
    await checkForUpdate({ isManual: false, now: NOW });
    expect(getAppUpdateState().phase).toBe("available");

    native.fetchManifest.mockResolvedValueOnce({
      status: "error",
      reason: "network",
      message: "x",
    });
    await checkForUpdate({ isManual: false, now: NOW * 2 });
    expect(getAppUpdateState()).toMatchObject({
      phase: "available",
      manifest: MANIFEST,
      errorReason: null,
    });
  });

  it("shows not_found and errors for a manual check", async () => {
    native.fetchManifest.mockResolvedValueOnce({ status: "not_found" });
    await checkForUpdate({ isManual: true, now: NOW });
    expect(getAppUpdateState()).toMatchObject({
      phase: "error",
      errorReason: "not_found",
      errorStage: "check",
    });

    native.fetchManifest.mockResolvedValueOnce({
      status: "error",
      reason: "rollback",
      message: "x",
    });
    await checkForUpdate({ isManual: true, now: NOW });
    expect(getAppUpdateState()).toMatchObject({
      phase: "error",
      errorReason: "rollback",
    });
  });

  it("does not record a failed check, so the next trigger can retry", async () => {
    native.fetchManifest.mockResolvedValue({
      status: "error",
      reason: "network",
      message: "x",
    });
    await checkForUpdate({ isManual: false, now: NOW });
    expect(native.recordCheck).not.toHaveBeenCalled();
  });

  it("does nothing while an update is already running", async () => {
    patchAppUpdateState({ phase: "downloading", manifest: MANIFEST });
    await checkForUpdate({ isManual: true, now: NOW });
    expect(native.fetchManifest).not.toHaveBeenCalled();
  });

  it("does nothing without the native module", async () => {
    (requireOptionalNativeModule as jest.Mock).mockReturnValue(null);
    await checkForUpdate({ isManual: true, now: NOW });
    expect(getAppUpdateState().phase).toBe("idle");
  });
});

describe("startAppUpdate", () => {
  beforeEach(() => {
    patchAppUpdateState({ phase: "available", manifest: MANIFEST });
  });

  it("downloads, verifies and installs, mapping progress into the store", async () => {
    const phases: string[] = [];
    native.downloadAndVerify.mockImplementation(async () => {
      listeners.onDownloadProgress({ downloadedBytes: 5, totalBytes: 10 });
      phases.push(getAppUpdateState().phase);
      expect(getAppUpdateState().progress).toEqual({
        downloadedBytes: 5,
        totalBytes: 10,
      });
      listeners.onDownloadProgress({ downloadedBytes: 10, totalBytes: 10 });
      phases.push(getAppUpdateState().phase);
      return { status: "verified", path: "/cache/101.apk" };
    });

    await startAppUpdate();

    expect(phases).toEqual(["downloading", "verifying"]);
    expect(native.downloadAndVerify).toHaveBeenCalledWith(MANIFEST);
    expect(native.install).toHaveBeenCalledWith("/cache/101.apk", 101);
    expect(getAppUpdateState().phase).toBe("installing");
  });

  it("goes to needs_permission without downloading when the permission is missing", async () => {
    native.canRequestPackageInstalls.mockReturnValue(false);
    await startAppUpdate();
    expect(getAppUpdateState().phase).toBe("needs_permission");
    expect(native.downloadAndVerify).not.toHaveBeenCalled();
  });

  it("reports a failed verification and never installs", async () => {
    native.downloadAndVerify.mockResolvedValue({
      status: "failed",
      reason: "signer_mismatch",
      message: "x",
    });
    await startAppUpdate();
    expect(getAppUpdateState()).toMatchObject({
      phase: "error",
      errorReason: "signer_mismatch",
      errorStage: "update",
    });
    expect(native.install).not.toHaveBeenCalled();
  });

  it("reports an install that fails right away", async () => {
    native.install.mockResolvedValue({
      status: "failed",
      reason: "storage",
      message: "x",
    });
    await startAppUpdate();
    expect(getAppUpdateState()).toMatchObject({
      phase: "error",
      errorReason: "storage",
    });
  });

  it("turns a rejected native call into an unknown error instead of throwing", async () => {
    native.downloadAndVerify.mockRejectedValue(new Error("boom"));
    await expect(startAppUpdate()).resolves.toBeUndefined();
    expect(getAppUpdateState()).toMatchObject({
      phase: "error",
      errorReason: "unknown",
    });
  });

  it("keeps installing on pending_user_action and fails on a late failure", async () => {
    await startAppUpdate();

    listeners.onInstallStatus({ status: "pending_user_action" });
    expect(getAppUpdateState().phase).toBe("installing");

    listeners.onInstallStatus({ status: "failure", reason: "blocked" });
    expect(getAppUpdateState()).toMatchObject({
      phase: "error",
      errorReason: "blocked",
      errorStage: "update",
    });
  });

  it("maps a late failure without reason to unknown", async () => {
    await startAppUpdate();
    listeners.onInstallStatus({ status: "failure" });
    expect(getAppUpdateState().errorReason).toBe("unknown");
  });

  it("ignores a second start while one is running", async () => {
    patchAppUpdateState({ phase: "downloading" });
    await startAppUpdate();
    expect(native.downloadAndVerify).not.toHaveBeenCalled();
  });

  it("waits for a running sync before installing, then installs after the cap", async () => {
    jest.useFakeTimers();
    try {
      beginSyncConnectionAttempt();
      const run = startAppUpdate();
      await jest.advanceTimersByTimeAsync(0);

      expect(getAppUpdateState().phase).toBe("waiting_for_sync");
      expect(native.install).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(120_000);
      await run;

      expect(native.install).toHaveBeenCalledTimes(1);
      expect(getAppUpdateState().phase).toBe("installing");
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("permission and dismissal", () => {
  it("opens the install permission settings", async () => {
    await requestInstallPermission();
    expect(native.openInstallPermissionSettings).toHaveBeenCalledTimes(1);
  });

  it("continues the update when the permission arrives after returning to the app", async () => {
    patchAppUpdateState({ phase: "needs_permission", manifest: MANIFEST });
    native.canRequestPackageInstalls.mockReturnValue(false);
    await recheckInstallPermission();
    expect(getAppUpdateState().phase).toBe("needs_permission");

    native.canRequestPackageInstalls.mockReturnValue(true);
    await recheckInstallPermission();
    expect(native.install).toHaveBeenCalled();
  });

  it("does not touch other phases when re-checking the permission", async () => {
    patchAppUpdateState({ phase: "available", manifest: MANIFEST });
    await recheckInstallPermission();
    expect(native.canRequestPackageInstalls).not.toHaveBeenCalled();
  });

  it("dismisses the prompt for the session without losing the update", () => {
    patchAppUpdateState({ phase: "available", manifest: MANIFEST });
    dismissAppUpdatePrompt();
    expect(getAppUpdateState()).toMatchObject({
      phase: "available",
      isPromptDismissed: true,
    });
  });
});
