/** Which main action the card offers next to "Buscar actualizaciones". */
export type AppUpdateSettingsCardActionKind = "update" | "open_permission";

/** Everything the card renders, derived from the shared update state. */
export interface AppUpdateSettingsCardView {
  readonly installedLabel: string;
  readonly statusLine: string;
  readonly isBusy: boolean;
  readonly action: {
    readonly kind: AppUpdateSettingsCardActionKind;
    readonly label: string;
  } | null;
}

/** Props of the dumb card content. */
export interface AppUpdateSettingsCardContentProps {
  readonly view: AppUpdateSettingsCardView;
  readonly onCheck: () => void;
  readonly onAction: () => void;
}

/** Result of the card hook; the view is null when this build cannot update itself. */
export interface UseAppUpdateSettingsCardResult {
  readonly view: AppUpdateSettingsCardView | null;
  readonly handleCheck: () => void;
  readonly handleAction: () => void;
}
