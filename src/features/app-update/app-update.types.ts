/** Phases of the update flow, shared by the headless runtime, the prompt and the Settings card. */
export type AppUpdatePhase =
  | "idle"
  | "checking"
  | "up_to_date"
  | "available"
  | "downloading"
  | "verifying"
  | "waiting_for_sync"
  | "installing"
  | "needs_permission"
  | "error";

/** The installed app as the native module reports it. */
export interface InstalledVersion {
  readonly packageName: string;
  readonly versionName: string;
  readonly versionCode: number;
  readonly signingCertSha256: string | null;
}

/** The manifest published next to every release (`update.json`), already validated natively. */
export interface UpdateManifest {
  readonly versionName: string;
  readonly versionCode: number;
  readonly apkUrl: string;
  readonly apkSize: number;
  readonly apkSha256: string;
  readonly signingCertSha256: string;
  readonly minSupportedVersionCode: number;
  readonly notes: string;
}

/** Persisted updater bookkeeping kept by the native module. */
export interface UpdaterState {
  readonly lastCheckAt: number | null;
  readonly highestVersionCodeSeen: number;
}

/** Why `fetchManifest` failed. */
export type FetchFailureReason = "network" | "invalid" | "rollback";

/** Why `downloadAndVerify` failed. */
export type DownloadFailureReason =
  | "network"
  | "storage"
  | "size_mismatch"
  | "hash_mismatch"
  | "signer_mismatch"
  | "package_mismatch"
  | "version_mismatch";

/** Why the install failed, immediately (`install`) or later (`onInstallStatus`). */
export type InstallFailureReason =
  | "invalid"
  | "storage"
  | "blocked"
  | "conflict"
  | "incompatible"
  | "aborted"
  | "unknown";

/** Every reason the UI can explain, plus `not_found` for a manual check against a missing manifest. */
export type AppUpdateErrorReason =
  | FetchFailureReason
  | DownloadFailureReason
  | InstallFailureReason
  | "not_found";

/** Result of `fetchManifest`. */
export type FetchManifestResult =
  | { readonly status: "ok"; readonly manifest: UpdateManifest }
  | { readonly status: "not_found" }
  | {
      readonly status: "error";
      readonly reason: FetchFailureReason;
      readonly message: string;
    };

/** Result of `downloadAndVerify`. */
export type DownloadAndVerifyResult =
  | { readonly status: "verified"; readonly path: string }
  | {
      readonly status: "failed";
      readonly reason: DownloadFailureReason;
      readonly message: string;
    };

/** Result of `install`. */
export type InstallResult =
  | { readonly status: "committed" }
  | {
      readonly status: "failed";
      readonly reason: "invalid" | "storage";
      readonly message: string;
    };

/** Payload of the `onDownloadProgress` event. */
export interface DownloadProgress {
  readonly downloadedBytes: number;
  readonly totalBytes: number;
}

/** Payload of the `onInstallStatus` event. */
export interface InstallStatusEvent {
  readonly status: "pending_user_action" | "failure";
  readonly reason?: InstallFailureReason;
  readonly message?: string;
}

/** A listener subscription returned by the native module. */
export interface NativeSubscription {
  readonly remove: () => void;
}

/** The native `ApkUpdater` Expo module surface (see the design contract of odd/tasks/apk-updater.md). */
export interface ApkUpdaterModule {
  readonly getInstalledVersion: () => InstalledVersion | null;
  readonly getUpdaterState: () => UpdaterState;
  readonly recordCheck: (atMs: number) => void;
  readonly fetchManifest: (url: string) => Promise<FetchManifestResult>;
  readonly canRequestPackageInstalls: () => boolean;
  readonly openInstallPermissionSettings: () => Promise<void>;
  readonly downloadAndVerify: (
    manifest: UpdateManifest,
  ) => Promise<DownloadAndVerifyResult>;
  readonly install: (
    path: string,
    versionCode: number,
  ) => Promise<InstallResult>;
  readonly addListener: {
    (
      eventName: "onDownloadProgress",
      listener: (event: DownloadProgress) => void,
    ): NativeSubscription;
    (
      eventName: "onInstallStatus",
      listener: (event: InstallStatusEvent) => void,
    ): NativeSubscription;
  };
}

/** Which step an error belongs to; the prompt only reopens for an update error. */
export type AppUpdateErrorStage = "check" | "update";

/** Everything the update UI reads. */
export interface AppUpdateState {
  readonly phase: AppUpdatePhase;
  readonly installed: InstalledVersion | null;
  readonly manifest: UpdateManifest | null;
  readonly isImportant: boolean;
  readonly progress: DownloadProgress | null;
  readonly errorReason: AppUpdateErrorReason | null;
  readonly errorStage: AppUpdateErrorStage | null;
  /** True once the user chose "Más tarde"; lasts for the app session only. */
  readonly isPromptDismissed: boolean;
}

/** Outcome of comparing the installed version with a manifest. */
export type OfferDecision =
  | { readonly kind: "up_to_date" }
  | { readonly kind: "available"; readonly isImportant: boolean };

/** Injected collaborators of the sync wait, so it is testable with fake timers. */
export interface WaitForSyncIdleDeps {
  readonly isSyncing: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  readonly setTimer: (callback: () => void, ms: number) => unknown;
  readonly clearTimer: (handle: unknown) => void;
  readonly capMs: number;
}

/** Injected clock and options of one check run. */
export interface CheckForUpdateOptions {
  /** A manual check ignores the 6 h window and reports errors. */
  readonly isManual: boolean;
  readonly now?: number;
}
