import { requireOptionalNativeModule } from "expo-modules-core";
import { APK_UPDATER_MODULE_NAME } from "./app-update.constants";
import type {
  ApkUpdaterModule,
  DownloadProgress,
  InstallStatusEvent,
} from "./app-update.types";

/** Returns the native updater, or null when this build does not ship it (updater disabled). */
export function getApkUpdater(): ApkUpdaterModule | null {
  return requireOptionalNativeModule<ApkUpdaterModule>(APK_UPDATER_MODULE_NAME);
}

/** Reports whether this build can update itself; the UI is hidden when it cannot. */
export function isApkUpdaterAvailable(): boolean {
  return getApkUpdater() !== null;
}

/** Listens to download progress; returns a remover, or null without the native module. */
export function subscribeDownloadProgress(
  listener: (event: DownloadProgress) => void,
): (() => void) | null {
  const subscription = getApkUpdater()?.addListener(
    "onDownloadProgress",
    listener,
  );

  return subscription ? () => subscription.remove() : null;
}

/** Listens to late install outcomes; returns a remover, or null without the native module. */
export function subscribeInstallStatus(
  listener: (event: InstallStatusEvent) => void,
): (() => void) | null {
  const subscription = getApkUpdater()?.addListener(
    "onInstallStatus",
    listener,
  );

  return subscription ? () => subscription.remove() : null;
}
