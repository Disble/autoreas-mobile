import { describeAppUpdateStatus } from "../../app-update.helpers";
import type { AppUpdateState } from "../../app-update.types";
import {
  APP_UPDATE_PROMPT_COPY,
  APP_UPDATE_STEP_COUNT,
  APP_UPDATE_STEPS,
  BULLET_PATTERN,
  EMPHASIS_PATTERN,
  HEADING_PATTERN,
  LINK_PATTERN,
} from "./app-update-prompt.constants";
import type {
  AppUpdatePromptAction,
  AppUpdateStepPhase,
  AppUpdatePromptNotice,
  AppUpdatePromptProgress,
  AppUpdatePromptView,
  ReleaseNoteBlock,
  ReleaseNoteBlockKind,
  ReleaseNoteSpan,
  ReleaseNoteSpanStyle,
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

/** Splits one line into plain, bold and code runs; an unclosed marker stays as written. */
function parseSpans(line: string, blockId: string): ReleaseNoteSpan[] {
  const text = line.replace(LINK_PATTERN, "$1");
  const parts: { text: string; style: ReleaseNoteSpanStyle }[] = [];
  let cursor = 0;

  for (const match of text.matchAll(EMPHASIS_PATTERN)) {
    if (match.index > cursor) {
      parts.push({ text: text.slice(cursor, match.index), style: "plain" });
    }
    parts.push(
      match[1] === undefined
        ? { text: match[2] ?? "", style: "code" }
        : { text: match[1], style: "bold" },
    );
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor), style: "plain" });
  }

  return parts.map((part, index) => ({ id: `${blockId}s${index}`, ...part }));
}

/** Reads one non-empty line as a heading, a bullet or a paragraph. */
function classifyLine(line: string): {
  kind: ReleaseNoteBlockKind;
  text: string;
} {
  const heading = HEADING_PATTERN.exec(line);
  if (heading) {
    return { kind: "heading", text: heading[1] ?? "" };
  }

  const bullet = BULLET_PATTERN.exec(line);
  if (bullet) {
    return { kind: "bullet", text: bullet[1] ?? "" };
  }

  return { kind: "paragraph", text: line };
}

/**
 * Parses the Markdown subset a release section uses: headings, bullets, paragraphs, bold, code
 * and links (shown as their text). One line is one block; blank lines are dropped.
 */
export function parseReleaseNotes(notes: string): ReleaseNoteBlock[] {
  return notes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line, index) => {
      const id = `b${index}`;
      const { kind, text } = classifyLine(line);

      return { id, kind, spans: parseSpans(text, id) };
    });
}

/** Builds the running-step block, or null when no step is running. */
function buildProgress(
  state: Readonly<AppUpdateState>,
  versionName: string,
): AppUpdatePromptProgress | null {
  if (!(state.phase in APP_UPDATE_STEPS)) {
    return null;
  }

  const step = APP_UPDATE_STEPS[state.phase as AppUpdateStepPhase];
  const percent =
    state.phase === "downloading" ? toProgressPercent(state.progress) : null;

  return {
    label: step.label(versionName),
    detail: step.detail,
    stepLabel: `Paso ${step.step} de ${APP_UPDATE_STEP_COUNT}`,
    percent,
    barValue: percent === null ? null : { min: 0, max: 100, now: percent },
    fillStyle: percent === null ? null : { width: `${percent}%` },
  };
}

/** Builds the message for a missing permission or a failed update; null otherwise. */
function buildNotice(
  state: Readonly<AppUpdateState>,
): AppUpdatePromptNotice | null {
  if (state.phase === "needs_permission") {
    return { tone: "warning", text: describeAppUpdateStatus(state) };
  }

  if (state.phase === "error") {
    return { tone: "danger", text: describeAppUpdateStatus(state) };
  }

  return null;
}

/** Builds the dialog view from the shared state; null when there is no update to show. */
export function buildAppUpdatePromptView(
  state: Readonly<AppUpdateState>,
): AppUpdatePromptView | null {
  if (state.manifest === null) {
    return null;
  }

  const progress = buildProgress(state, state.manifest.versionName);
  const notice = buildNotice(state);

  return {
    title: `Nueva versión ${state.manifest.versionName} disponible`,
    noteBlocks:
      progress === null && notice === null
        ? parseReleaseNotes(state.manifest.notes)
        : [],
    importantNote: state.isImportant
      ? APP_UPDATE_PROMPT_COPY.importantNote
      : null,
    progress,
    notice,
    dismissLabel:
      progress === null
        ? APP_UPDATE_PROMPT_COPY.dismissLabel
        : APP_UPDATE_PROMPT_COPY.hideLabel,
    primaryAction: resolvePrimaryAction(state.phase),
  };
}
