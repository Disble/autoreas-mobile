import { describeAppUpdateStatus } from "../../app-update.helpers";
import type { AppUpdateState } from "../../app-update.types";
import { APP_UPDATE_PROMPT_COPY } from "./app-update-prompt.constants";
import type {
  AppUpdatePromptAction,
  AppUpdatePromptView,
} from "./app-update-prompt.types";

/** Chooses the dialog's main button for a phase; null while a step is running. */
function resolvePrimaryAction(
  phase: AppUpdateState["phase"],
): AppUpdatePromptAction | null {
  switch (phase) {
    case "available":
      return { kind: "update", label: APP_UPDATE_PROMPT_COPY.updateLabel };
    case "error":
      return { kind: "update", label: APP_UPDATE_PROMPT_COPY.retryLabel };
    case "needs_permission":
      return {
        kind: "open_permission",
        label: APP_UPDATE_PROMPT_COPY.openPermissionLabel,
      };
    default:
      return null;
  }
}

/** Converts download progress to a whole percentage, or null when the total is unknown. */
export function toProgressPercent(
  progress: AppUpdateState["progress"],
): number | null {
  if (progress === null || progress.totalBytes <= 0) {
    return null;
  }

  const percent = Math.round(
    (progress.downloadedBytes / progress.totalBytes) * 100,
  );

  return Math.min(100, Math.max(0, percent));
}

/** Builds the dialog view from the shared state; null when there is no update to show. */
export function buildAppUpdatePromptView(
  state: Readonly<AppUpdateState>,
): AppUpdatePromptView | null {
  if (state.manifest === null) {
    return null;
  }

  const isOffered = state.phase === "available";

  return {
    title: `Nueva versión ${state.manifest.versionName} disponible`,
    notes: state.manifest.notes,
    importantNote: state.isImportant
      ? APP_UPDATE_PROMPT_COPY.importantNote
      : null,
    statusLine: isOffered ? null : describeAppUpdateStatus(state),
    progressPercent:
      state.phase === "downloading" ? toProgressPercent(state.progress) : null,
    primaryAction: resolvePrimaryAction(state.phase),
  };
}
