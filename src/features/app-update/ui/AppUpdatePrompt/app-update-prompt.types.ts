import type { AppUpdatePhase } from "../../app-update.types";

/** What the dialog's main button does. */
export type AppUpdatePromptActionKind = "update" | "open_permission";

/** The dialog's main button. */
export interface AppUpdatePromptAction {
  readonly kind: AppUpdatePromptActionKind;
  readonly label: string;
}

/** The phases the dialog shows as a running step. */
export type AppUpdateStepPhase = Extract<
  AppUpdatePhase,
  "downloading" | "verifying" | "waiting_for_sync" | "installing"
>;

/** How one run of release-notes text is emphasised. */
export type ReleaseNoteSpanStyle = "plain" | "bold" | "code";

/** One run of release-notes text with a single emphasis. */
export interface ReleaseNoteSpan {
  readonly id: string;
  readonly text: string;
  readonly style: ReleaseNoteSpanStyle;
}

/** The Markdown blocks the dialog renders; anything else reads as a paragraph. */
export type ReleaseNoteBlockKind = "heading" | "bullet" | "paragraph";

/** One line of the release notes, already parsed from Markdown. */
export interface ReleaseNoteBlock {
  readonly id: string;
  readonly kind: ReleaseNoteBlockKind;
  readonly spans: readonly ReleaseNoteSpan[];
}

/** The running step of the update, shown as its own block. */
export interface AppUpdatePromptProgress {
  readonly label: string;
  readonly detail: string;
  /** Position of the step in the run, for example "Paso 1 de 3". */
  readonly stepLabel: string;
  /** Download progress, 0-100, or null when the step has no measurable progress. */
  readonly percent: number | null;
  /** Accessible value of the bar, or null when there is no bar. */
  readonly barValue: {
    readonly min: number;
    readonly max: number;
    readonly now: number;
  } | null;
  /** Style of the bar's fill, or null when there is no bar. */
  readonly fillStyle: { readonly width: `${number}%` } | null;
}

/** A message that needs the user's attention before the update can go on. */
export interface AppUpdatePromptNotice {
  readonly tone: "warning" | "danger";
  readonly text: string;
}

/** Everything the dialog renders, already derived from the shared update state. */
export interface AppUpdatePromptView {
  readonly title: string;
  /** Release notes; empty while a step runs or a notice is shown. */
  readonly noteBlocks: readonly ReleaseNoteBlock[];
  readonly importantNote: string | null;
  readonly progress: AppUpdatePromptProgress | null;
  readonly notice: AppUpdatePromptNotice | null;
  readonly dismissLabel: string;
  readonly primaryAction: AppUpdatePromptAction | null;
}

/** Result of the prompt hook. */
export interface UseAppUpdatePromptResult {
  readonly isOpen: boolean;
  readonly view: AppUpdatePromptView | null;
  readonly handlePrimaryAction: () => void;
  readonly handleDismiss: () => void;
}

/** Props of the dumb dialog content. */
export interface AppUpdatePromptContentProps {
  readonly view: AppUpdatePromptView;
  readonly onPrimaryAction: () => void;
  readonly onDismiss: () => void;
}

/** Props of the release-notes list. */
export interface AppUpdatePromptNotesProps {
  readonly blocks: readonly ReleaseNoteBlock[];
}

/** Props of one release-notes line. */
export interface AppUpdatePromptNoteProps {
  readonly block: ReleaseNoteBlock;
}

/** Props of the running-step block. */
export interface AppUpdatePromptProgressProps {
  readonly progress: AppUpdatePromptProgress;
}
