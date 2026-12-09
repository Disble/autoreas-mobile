import { INITIAL_APP_UPDATE_STATE } from "../../../../src/features/app-update/app-update.constants";
import type {
  AppUpdateState,
  UpdateManifest,
} from "../../../../src/features/app-update/app-update.types";
import {
  buildAppUpdatePromptView,
  parseReleaseNotes,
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
        noteBlocks: [
          {
            id: "b0",
            kind: "paragraph",
            spans: [{ id: "b0s0", text: "Mejoras", style: "plain" }],
          },
        ],
        importantNote: null,
        progress: null,
        notice: null,
        dismissLabel: "Más tarde",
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

  it("shows a measured progress step and no button or notes while downloading", () => {
    const view = buildAppUpdatePromptView(
      stateWith({
        phase: "downloading",
        progress: { downloadedBytes: 5, totalBytes: 10 },
      }),
    );
    expect(view).toMatchObject({
      noteBlocks: [],
      notice: null,
      dismissLabel: "Ocultar",
      primaryAction: null,
      progress: {
        label: "Descargando la versión 2.9.0",
        stepLabel: "Paso 1 de 3",
        percent: 50,
        barValue: { min: 0, max: 100, now: 50 },
        fillStyle: { width: "50%" },
      },
    });
  });

  it("has no measurable progress before the first download event", () => {
    expect(
      buildAppUpdatePromptView(stateWith({ phase: "downloading" }))?.progress,
    ).toMatchObject({ percent: null, barValue: null, fillStyle: null });
  });

  it.each([
    ["verifying", "Verificando la descarga", "Paso 2 de 3"],
    ["waiting_for_sync", "Esperando a la sincronización", "Paso 3 de 3"],
    ["installing", "Instalando", "Paso 3 de 3"],
  ] as const)("names the %s step without a percentage", (phase, label, stepLabel) => {
    expect(
      buildAppUpdatePromptView(
        stateWith({ phase, progress: { downloadedBytes: 10, totalBytes: 10 } }),
      )?.progress,
    ).toMatchObject({ label, stepLabel, percent: null, barValue: null, fillStyle: null });
  });

  it("tells the user the app closes when the install finishes", () => {
    expect(
      buildAppUpdatePromptView(stateWith({ phase: "installing" }))?.progress
        ?.detail,
    ).toMatch(/se cerrará/);
  });

  it("offers the permission setting when the permission is missing", () => {
    const view = buildAppUpdatePromptView(
      stateWith({ phase: "needs_permission" }),
    );
    expect(view?.primaryAction).toEqual({
      kind: "open_permission",
      label: "Abrir ajustes",
    });
    expect(view?.notice).toEqual({
      tone: "warning",
      text: "Permite instalar actualizaciones desde Autoreas para continuar.",
    });
    expect(view?.progress).toBeNull();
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
    expect(view?.notice?.tone).toBe("danger");
    expect(view?.notice?.text).toMatch(/Auto Blocker/);
    expect(view?.dismissLabel).toBe("Más tarde");
  });
});

describe("parseReleaseNotes", () => {
  it("reads headings, bullets and paragraphs and skips blank lines", () => {
    expect(
      parseReleaseNotes("Intro line\n\n### Fixed\n\n- One\n* Two\n").map(
        (block) => [block.kind, block.spans.map((span) => span.text).join("")],
      ),
    ).toEqual([
      ["paragraph", "Intro line"],
      ["heading", "Fixed"],
      ["bullet", "One"],
      ["bullet", "Two"],
    ]);
  });

  it("splits bold and code spans and keeps only the text of a link", () => {
    expect(
      parseReleaseNotes("- A **bold** and `code` [link](https://x.y) end")[0]
        ?.spans.map((span) => [span.text, span.style]),
    ).toEqual([
      ["A ", "plain"],
      ["bold", "bold"],
      [" and ", "plain"],
      ["code", "code"],
      [" link end", "plain"],
    ]);
  });

  it("keeps an unclosed marker as plain text and gives every part a unique id", () => {
    const blocks = parseReleaseNotes("Half **open\n- `a` b");
    expect(blocks[0]?.spans).toEqual([
      { id: "b0s0", text: "Half **open", style: "plain" },
    ]);
    expect(blocks[1]?.spans.map((span) => span.id)).toEqual(["b1s0", "b1s1"]);
  });

  it("is empty for empty notes", () => {
    expect(parseReleaseNotes("  \n")).toEqual([]);
  });
});
