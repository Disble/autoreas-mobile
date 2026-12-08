import { useCallback } from "react";
import { isAppUpdatePromptOpen } from "../../app-update.helpers";
import {
  dismissAppUpdatePrompt,
  requestInstallPermission,
  startAppUpdate,
} from "../../app-update-flow.helpers";
import { useAppUpdateRuntime } from "../../use-app-update-runtime";
import { useAppUpdateState } from "../../use-app-update-state";
import { buildAppUpdatePromptView } from "./app-update-prompt.helpers";
import type { UseAppUpdatePromptResult } from "./app-update-prompt.types";

/**
 * Drives the global update dialog. It also mounts the headless triggers of the automatic check,
 * because this component is already mounted once for the whole app beside the other global prompts.
 */
export function useAppUpdatePrompt(): UseAppUpdatePromptResult {
  // 1. Refs

  // 2. State

  // 3. Context/3rd Party Hooks
  useAppUpdateRuntime();
  const state = useAppUpdateState();

  // 4. Queries/Mutations

  // 5. Derived State
  const isOpen = isAppUpdatePromptOpen(state);
  const view = buildAppUpdatePromptView(state);

  // 6. Callbacks
  const handlePrimaryAction = useCallback(() => {
    if (view?.primaryAction?.kind === "open_permission") {
      void requestInstallPermission();
      return;
    }

    void startAppUpdate();
  }, [view?.primaryAction?.kind]);

  const handleDismiss = useCallback(() => {
    dismissAppUpdatePrompt();
  }, []);

  // 7. Effects

  return { isOpen, view, handlePrimaryAction, handleDismiss };
}
