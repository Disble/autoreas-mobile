import { INITIAL_APP_UPDATE_STATE } from "../../../../src/features/app-update/app-update.constants";
import type {
  AppUpdateState,
  UpdateManifest,
} from "../../../../src/features/app-update/app-update.types";
import {
  buildAppUpdatePromptView,
  toProgressPercent,
} from "../../../../src/features/app-update/ui/AppUpdatePrompt/app-update-prompt.helpers";

/** Test fixture `MANIFEST`, shared by the cases below. */
const MANIFEST: UpdateManifest = {
  versionName: "2.9.0",
  versionCode: 101,
  apkUrl: "https://github.com/x/y.apk",
  apkSize: 10,
  apkSha256: "b".repeat(64),
  signingCertSha256: "a".repeat(64),
  minSupportedVersionCode: 0,
  notes: "Mejoras",
};

/** Builds a state from the initial one. */
function stateWith(patch: Partial<AppUpdateState>): AppUpdateState {
  return { ...INITIAL_APP_UPDATE_STATE, manifest: MANIFEST, ...patch };
}

describe("toProgressPercent", () => {
  it("rounds and clamps", () => {
    expect(toProgressPercent({ downloadedBytes: 1, totalBytes: 3 })).toBe(33);
    expect(toProgressPercent({ downloadedBytes: 20, totalBytes: 10 })).toBe(
      100,
    );
  });

  it("is null without progress or a total", () => {
    expect(toProgressPercent(null)).toBeNull();
    expect(toProgressPercent({ downloadedBytes: 1, totalBytes: 0 })).toBeNull();
  });
});

describe("buildAppUpdatePromptView", () => {
  it("has no view without an update", () => {
    expect(
      buildAppUpdatePromptView({ ...INITIAL_APP_UPDATE_STATE }),
    ).toBeNull();
  });

  it('offers "Actualizar" with title and notes and no status line', () => {
    expect(buildAppUpdatePromptView(stateWith({ phase: "available" }))).toEqual(
      {
        title: "Nueva versión 2.9.0 disponible",
        notes: "Mejoras",
        importantNote: null,
        statusLine: null,
        progressPercent: null,
        primaryAction: { kind: "update", label: "Actualizar" },
      },
    );
  });

  it("flags an important update", () => {
    expect(
      buildAppUpdatePromptView(
        stateWith({ phase: "available", isImportant: true }),
      )?.importantNote,
    ).toMatch(/importante/);
  });

  it("shows progress and no button while downloading", () => {
    const view = buildAppUpdatePromptView(
      stateWith({
        phase: "downloading",
        progress: { downloadedBytes: 5, totalBytes: 10 },
      }),
    );
    expect(view).toMatchObject({
      statusLine: "Descargando la versión 2.9.0…",
      progressPercent: 50,
      primaryAction: null,
    });
  });

  it("offers the permission setting when the permission is missing", () => {
    const view = buildAppUpdatePromptView(
      stateWith({ phase: "needs_permission" }),
    );
    expect(view?.primaryAction).toEqual({
      kind: "open_permission",
      label: "Abrir ajustes",
    });
    expect(view?.statusLine).toMatch(
      /Permite instalar actualizaciones desde Autoreas/,
    );
  });

  it("offers a retry with the failure copy after an update error", () => {
    const view = buildAppUpdatePromptView(
      stateWith({
        phase: "error",
        errorReason: "blocked",
        errorStage: "update",
      }),
    );
    expect(view?.primaryAction).toEqual({
      kind: "update",
      label: "Reintentar",
    });
    expect(view?.statusLine).toMatch(/Auto Blocker/);
  });
});
