import {
  APP_UPDATE_AUTO_CHECK_WINDOW_MS,
  APP_UPDATE_BUSY_PHASES,
  APP_UPDATE_ERROR_COPY,
  APP_UPDATE_PROMPT_PHASES,
  APP_UPDATE_STATUS_LINES,
} from "./app-update.constants";
import type {
  AppUpdateErrorReason,
  AppUpdateState,
  InstalledVersion,
  OfferDecision,
  UpdateManifest,
} from "./app-update.types";

/** Decides whether an automatic check may run: never checked, or the 6 h window has passed. */
export function shouldAutoCheck(
  lastCheckAt: number | null,
  now: number,
): boolean {
  if (lastCheckAt === null) {
    return true;
  }

  return (
    now - lastCheckAt >= APP_UPDATE_AUTO_CHECK_WINDOW_MS || lastCheckAt > now
  );
}

/**
 * Compares the installed app with a manifest. An update is offered only for a higher versionCode;
 * it is important when the installed build is below the manifest's minimum supported one.
 */
export function decideOffer(
  installed: InstalledVersion,
  manifest: UpdateManifest,
): OfferDecision {
  if (manifest.versionCode <= installed.versionCode) {
    return { kind: "up_to_date" };
  }

  return {
    kind: "available",
    isImportant: manifest.minSupportedVersionCode > installed.versionCode,
  };
}

/** Returns the neutral Spanish copy that explains a failure reason. */
export function getAppUpdateErrorMessage(reason: AppUpdateErrorReason): string {
  return APP_UPDATE_ERROR_COPY[reason];
}

/** Reports whether a check or an update is already running. */
export function isAppUpdateBusy(state: AppUpdateState): boolean {
  return APP_UPDATE_BUSY_PHASES.includes(state.phase);
}

/**
 * Reports whether the global prompt should be open: it shows an update the user has not put off
 * this session, and an error only when it belongs to the update (a failed check stays in Settings).
 */
export function isAppUpdatePromptOpen(state: AppUpdateState): boolean {
  if (state.manifest === null || state.isPromptDismissed) {
    return false;
  }

  if (state.phase === "error") {
    return state.errorStage === "update";
  }

  return APP_UPDATE_PROMPT_PHASES.includes(state.phase);
}

/** Describes the current phase in one line, for the Settings card and the prompt. */
export function describeAppUpdateStatus(state: AppUpdateState): string {
  if (state.phase === "error") {
    return getAppUpdateErrorMessage(state.errorReason ?? "unknown");
  }

  return APP_UPDATE_STATUS_LINES[state.phase](state.manifest?.versionName ?? "");
}
