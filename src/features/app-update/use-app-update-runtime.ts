import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import * as Network from "expo-network";
import {
  checkForUpdate,
  recheckInstallPermission,
} from "./app-update-flow.helpers";
import { isApkUpdaterAvailable } from "./app-update-native.helpers";

/**
 * Headless triggers of the automatic check: bootstrap, the app coming back to the foreground and
 * the network coming back. The check itself skips the 6 h window; there is no periodic polling.
 * Back in the foreground it also re-checks the install permission the user may have just granted.
 */
export function useAppUpdateRuntime(): void {
  // 1. Refs
  const lastConnectivityRef = useRef<boolean | null>(null);
  const lastAppStateRef = useRef(AppState.currentState);

  // 2. State

  // 3. Context/3rd Party Hooks

  // 4. Queries/Mutations

  // 5. Derived State

  // 6. Callbacks

  // 7. Effects
  useEffect(() => {
    if (!isApkUpdaterAvailable()) {
      return undefined;
    }

    void checkForUpdate({ isManual: false });

    const appStateSubscription = AppState.addEventListener(
      "change",
      (nextAppState) => {
        const previousAppState = lastAppStateRef.current;
        lastAppStateRef.current = nextAppState;

        if (previousAppState !== "active" && nextAppState === "active") {
          void recheckInstallPermission();
          void checkForUpdate({ isManual: false });
        }
      },
    );

    const networkSubscription = Network.addNetworkStateListener((state) => {
      const isConnected = state.isConnected === true;
      const wasOffline = lastConnectivityRef.current === false;
      lastConnectivityRef.current = isConnected;

      if (wasOffline && isConnected) {
        void checkForUpdate({ isManual: false });
      }
    });

    return () => {
      appStateSubscription.remove();
      networkSubscription.remove();
    };
  }, []);
}
