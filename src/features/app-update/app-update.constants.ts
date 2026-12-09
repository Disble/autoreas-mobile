import type {
  AppUpdateErrorReason,
  AppUpdatePhase,
  AppUpdateState,
} from "./app-update.types";

/** Name the native updater module registers under. */
export const APK_UPDATER_MODULE_NAME = "ApkUpdater";

/** Manifest published with every release; `latest` resolves to the newest published release. */
export const APP_UPDATE_MANIFEST_URL =
  "https://github.com/Disble/autoreas-mobile/releases/latest/download/update.json";

/** Automatic checks are skipped for this long after the last check (6 h). */
export const APP_UPDATE_AUTO_CHECK_WINDOW_MS = 6 * 60 * 60 * 1000;

/** The install waits at most this long for a running sync, then installs anyway (120 s). */
export const APP_UPDATE_SYNC_WAIT_CAP_MS = 120 * 1000;

/** Phases during which a check or an update is already running. */
export const APP_UPDATE_BUSY_PHASES: readonly AppUpdatePhase[] = [
  "checking",
  "downloading",
  "verifying",
  "waiting_for_sync",
  "installing",
];

/** Phases in which the prompt shows the update. */
export const APP_UPDATE_PROMPT_PHASES: readonly AppUpdatePhase[] = [
  "available",
  "downloading",
  "verifying",
  "waiting_for_sync",
  "installing",
  "needs_permission",
  "error",
];

/** State before anything ran. */
export const INITIAL_APP_UPDATE_STATE: AppUpdateState = {
  phase: "idle",
  installed: null,
  manifest: null,
  isImportant: false,
  progress: null,
  errorReason: null,
  errorStage: null,
  isPromptDismissed: false,
};

/** Neutral Spanish copy for every failure reason. */
export const APP_UPDATE_ERROR_COPY: Readonly<
  Record<AppUpdateErrorReason, string>
> = {
  network: "Sin conexión. Revisa tu red e inténtalo de nuevo.",
  invalid:
    "La información de la actualización no es válida. No se instaló nada.",
  rollback:
    "La versión publicada es anterior a una que ya se vio. No se instalará.",
  storage: "No hay espacio suficiente para descargar la actualización.",
  size_mismatch:
    "El archivo descargado está incompleto o dañado. No se instaló.",
  hash_mismatch: "El archivo descargado está dañado. No se instaló.",
  signer_mismatch:
    "Esta versión de la app no puede actualizarse sola. Hay que instalar la nueva versión a mano.",
  package_mismatch:
    "El archivo descargado no corresponde a esta app. No se instaló.",
  version_mismatch:
    "El archivo descargado no es la versión anunciada. No se instaló.",
  blocked:
    "Android bloqueó la instalación. Samsung Auto Blocker u otra protección parecida puede ser la causa. Desactívala un momento e inténtalo de nuevo.",
  conflict:
    "Otra versión instalada de la app entra en conflicto con esta actualización.",
  incompatible: "La actualización no es compatible con este dispositivo.",
  aborted: "La instalación se canceló.",
  unknown: "No se pudo instalar la actualización.",
  not_found: "Todavía no hay información de actualizaciones publicada.",
};

/** One-line status per phase except `error`, which reads its reason instead. */
export const APP_UPDATE_STATUS_LINES: Readonly<
  Record<Exclude<AppUpdateState["phase"], "error">, (versionName: string) => string>
> = {
  idle: () => "Aún no se buscaron actualizaciones.",
  checking: () => "Buscando actualizaciones…",
  up_to_date: () => "La app está al día.",
  available: (versionName) => `Nueva versión ${versionName} disponible.`,
  downloading: (versionName) => `Descargando la versión ${versionName}…`,
  verifying: () => "Verificando la descarga…",
  waiting_for_sync: () => "Esperando a que termine la sincronización…",
  installing: () => "Instalando…",
  needs_permission: () => "Permite instalar actualizaciones desde Autoreas para continuar.",
};
