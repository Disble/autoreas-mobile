import { useSyncExternalStore } from "react";
import { getAppUpdateState, subscribeAppUpdate } from "./app-update.store";
import type { AppUpdateState } from "./app-update.types";

/** Subscribes a component to the shared update state. */
export function useAppUpdateState(): AppUpdateState {
  return useSyncExternalStore(subscribeAppUpdate, getAppUpdateState);
}
