/** What the dialog's main button does. */
export type AppUpdatePromptActionKind = "update" | "open_permission";

/** The dialog's main button. */
export interface AppUpdatePromptAction {
  readonly kind: AppUpdatePromptActionKind;
  readonly label: string;
}

/** Everything the dialog renders, already derived from the shared update state. */
export interface AppUpdatePromptView {
  readonly title: string;
  readonly notes: string;
  readonly importantNote: string | null;
  /** Status line shown while the update runs or after it failed; null while it is just offered. */
  readonly statusLine: string | null;
  /** Download progress, 0-100, or null when it has no measurable progress. */
  readonly progressPercent: number | null;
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
