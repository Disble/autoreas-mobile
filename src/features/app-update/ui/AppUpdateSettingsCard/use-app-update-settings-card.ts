import { useCallback, useState } from "react";
import {
  checkForUpdate,
  requestInstallPermission,
  startAppUpdate,
} from "../../app-update-flow.helpers";
import {
  getApkUpdater,
  isApkUpdaterAvailable,
} from "../../app-update-native.helpers";
import { useAppUpdateState } from "../../use-app-update-state";
import { buildAppUpdateSettingsCardView } from "./app-update-settings-card.helpers";
import type { UseAppUpdateSettingsCardResult } from "./app-update-settings-card.types";

/** Drives the Settings card: shows the shared update state and runs a manual check or the update. */
export function useAppUpdateSettingsCard(): UseAppUpdateSettingsCardResult {
  // 1. Refs

  // 2. State
  const [isAvailable] = useState(isApkUpdaterAvailable);
  const [fallbackInstalled] = useState(
    () => getApkUpdater()?.getInstalledVersion() ?? null,
  );

  // 3. Context/3rd Party Hooks
  const state = useAppUpdateState();

  // 4. Queries/Mutations

  // 5. Derived State
  const view = isAvailable
    ? buildAppUpdateSettingsCardView(state, fallbackInstalled)
    : null;

  // 6. Callbacks
  const handleCheck = useCallback(() => {
    void checkForUpdate({ isManual: true });
  }, []);

  const handleAction = useCallback(() => {
    if (view?.action?.kind === "open_permission") {
      void requestInstallPermission();
      return;
    }

    void startAppUpdate();
  }, [view?.action?.kind]);

  // 7. Effects

  return { view, handleCheck, handleAction };
}
