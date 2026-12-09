import type {
  AppUpdateStepPhase,
  ReleaseNoteBlockKind,
  ReleaseNoteSpanStyle,
} from "./app-update-prompt.types";

/** Copy of the global update dialog. */
export const APP_UPDATE_PROMPT_COPY = {
  dismissLabel: "Más tarde",
  hideLabel: "Ocultar",
  updateLabel: "Actualizar",
  retryLabel: "Reintentar",
  openPermissionLabel: "Abrir ajustes",
  importantNote:
    "Esta actualización es importante: la versión instalada ya no es compatible.",
} as const;

/** How many steps a run has: download, verify, install. */
export const APP_UPDATE_STEP_COUNT = 3;

/** Position, label and explanation of every running step. */
export const APP_UPDATE_STEPS: Readonly<
  Record<
    AppUpdateStepPhase,
    {
      readonly step: number;
      readonly label: (versionName: string) => string;
      readonly detail: string;
    }
  >
> = {
  downloading: {
    step: 1,
    label: (versionName) => `Descargando la versión ${versionName}`,
    detail: "Puedes seguir usando la app mientras se descarga.",
  },
  verifying: {
    step: 2,
    label: () => "Verificando la descarga",
    detail: "Se comprueba que el archivo sea auténtico y esté completo.",
  },
  waiting_for_sync: {
    step: 3,
    label: () => "Esperando a la sincronización",
    detail: "La instalación empieza cuando termine la sincronización en curso.",
  },
  installing: {
    step: 3,
    label: () => "Instalando",
    detail:
      "Android puede pedirte una confirmación. La app se cerrará al terminar: ábrela de nuevo desde su icono.",
  },
};

/** Text classes of each release-notes block; a heading stays below the dialog title (`text-lg`). */
export const RELEASE_NOTE_BLOCK_CLASSES: Readonly<
  Record<ReleaseNoteBlockKind, string>
> = {
  heading: "text-sm font-semibold text-foreground",
  bullet: "flex-1 text-sm leading-5 text-muted",
  paragraph: "text-sm leading-5 text-muted",
};

/** Text classes of each emphasis inside a release-notes line; plain inherits the line. */
export const RELEASE_NOTE_SPAN_CLASSES: Readonly<
  Record<ReleaseNoteSpanStyle, string>
> = {
  plain: "",
  bold: "font-semibold text-foreground",
  code: "font-medium text-foreground",
};

/** Matches a closed `**bold**` or `` `code` `` run inside a line. */
export const EMPHASIS_PATTERN = /\*\*([^*]+)\*\*|`([^`]+)`/g;
/** Matches a Markdown link, keeping its text. */
export const LINK_PATTERN = /\[([^\]]+)\]\([^)]*\)/g;
/** Matches a heading line of any level. */
export const HEADING_PATTERN = /^#{1,6}\s+(.*)$/;
/** Matches a bullet line. */
export const BULLET_PATTERN = /^[-*]\s+(.*)$/;
