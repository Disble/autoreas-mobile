import {
  describeAppUpdateStatus,
  isAppUpdateBusy,
} from "../../app-update.helpers";
import type { AppUpdateState, InstalledVersion } from "../../app-update.types";
import { APP_UPDATE_SETTINGS_COPY } from "./app-update-settings-card.constants";
import type { AppUpdateSettingsCardView } from "./app-update-settings-card.types";

/** Builds the card view; `fallbackInstalled` is read from the native module before any check ran. */
export function buildAppUpdateSettingsCardView(
  state: Readonly<AppUpdateState>,
  fallbackInstalled: InstalledVersion | null,
): AppUpdateSettingsCardView {
  const installed = state.installed ?? fallbackInstalled;
  const hasUpdate = state.manifest !== null;

  let action: AppUpdateSettingsCardView["action"] = null;
  if (state.phase === "needs_permission") {
    action = {
      kind: "open_permission",
      label: APP_UPDATE_SETTINGS_COPY.openPermissionLabel,
    };
  } else if (
    hasUpdate &&
    (state.phase === "available" || state.phase === "error")
  ) {
    action = { kind: "update", label: APP_UPDATE_SETTINGS_COPY.updateLabel };
  }

  return {
    installedLabel: installed
      ? `Versión instalada ${installed.versionName}`
      : APP_UPDATE_SETTINGS_COPY.unknownVersion,
    statusLine: describeAppUpdateStatus(state),
    isBusy: isAppUpdateBusy(state),
    action,
  };
}
