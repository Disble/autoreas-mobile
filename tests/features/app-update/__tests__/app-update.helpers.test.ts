import {
  APP_UPDATE_AUTO_CHECK_WINDOW_MS,
  APP_UPDATE_ERROR_COPY,
  INITIAL_APP_UPDATE_STATE,
} from "../../../../src/features/app-update/app-update.constants";
import {
  decideOffer,
  describeAppUpdateStatus,
  getAppUpdateErrorMessage,
  isAppUpdateBusy,
  isAppUpdatePromptOpen,
  shouldAutoCheck,
} from "../../../../src/features/app-update/app-update.helpers";
import type {
  AppUpdateState,
  InstalledVersion,
  UpdateManifest,
} from "../../../../src/features/app-update/app-update.types";

/** Test fixture `INSTALLED`, shared by the cases below. */
const INSTALLED: InstalledVersion = {
  packageName: "com.autoreas.mobile",
  versionName: "2.8.2",
  versionCode: 100,
  signingCertSha256: "a".repeat(64),
};

/** Test fixture `MANIFEST`, shared by the cases below. */
const MANIFEST: UpdateManifest = {
  versionName: "2.9.0",
  versionCode: 101,
  apkUrl:
    "https://github.com/Disble/autoreas-mobile/releases/download/v2.9.0/app.apk",
  apkSize: 10,
  apkSha256: "b".repeat(64),
  signingCertSha256: "a".repeat(64),
  minSupportedVersionCode: 0,
  notes: "Notas",
};

/** Builds a state from the initial one. */
function stateWith(patch: Partial<AppUpdateState>): AppUpdateState {
  return { ...INITIAL_APP_UPDATE_STATE, ...patch };
}

describe("shouldAutoCheck", () => {
  const now = 10 * APP_UPDATE_AUTO_CHECK_WINDOW_MS;

  it("checks when nothing was ever checked", () => {
    expect(shouldAutoCheck(null, now)).toBe(true);
  });

  it("skips inside the 6 h window", () => {
    expect(
      shouldAutoCheck(now - APP_UPDATE_AUTO_CHECK_WINDOW_MS + 1, now),
    ).toBe(false);
  });

  it("checks exactly at the window edge", () => {
    expect(shouldAutoCheck(now - APP_UPDATE_AUTO_CHECK_WINDOW_MS, now)).toBe(
      true,
    );
  });

  it("checks when the stored timestamp is in the future (clock moved back)", () => {
    expect(shouldAutoCheck(now + 5000, now)).toBe(true);
  });
});

describe("decideOffer", () => {
  it("reports up_to_date for an equal versionCode", () => {
    expect(decideOffer(INSTALLED, { ...MANIFEST, versionCode: 100 })).toEqual({
      kind: "up_to_date",
    });
  });

  it("reports up_to_date for a lower versionCode", () => {
    expect(decideOffer(INSTALLED, { ...MANIFEST, versionCode: 99 })).toEqual({
      kind: "up_to_date",
    });
  });

  it("offers a higher versionCode as not important", () => {
    expect(decideOffer(INSTALLED, MANIFEST)).toEqual({
      kind: "available",
      isImportant: false,
    });
  });

  it("marks it important only when minSupportedVersionCode is above the installed one", () => {
    expect(
      decideOffer(INSTALLED, { ...MANIFEST, minSupportedVersionCode: 101 }),
    ).toEqual({
      kind: "available",
      isImportant: true,
    });
    expect(
      decideOffer(INSTALLED, { ...MANIFEST, minSupportedVersionCode: 100 }),
    ).toEqual({
      kind: "available",
      isImportant: false,
    });
  });
});

describe("getAppUpdateErrorMessage", () => {
  it("explains a foreign signer as a manual install", () => {
    expect(getAppUpdateErrorMessage("signer_mismatch")).toMatch(
      /no puede actualizarse sola/,
    );
    expect(getAppUpdateErrorMessage("signer_mismatch")).toMatch(/a mano/);
  });

  it("names Samsung Auto Blocker for a blocked install", () => {
    expect(getAppUpdateErrorMessage("blocked")).toMatch(/Auto Blocker/);
  });

  it("explains storage and network", () => {
    expect(getAppUpdateErrorMessage("storage")).toMatch(/espacio/);
    expect(getAppUpdateErrorMessage("network")).toMatch(/conexión/);
  });

  it("has non-empty copy for every reason and never mentions Bridge", () => {
    for (const copy of Object.values(APP_UPDATE_ERROR_COPY)) {
      expect(copy.length).toBeGreaterThan(10);
      expect(copy).not.toMatch(/bridge/i);
    }
  });
});

describe("isAppUpdateBusy / isAppUpdatePromptOpen", () => {
  it("is busy while checking, downloading, verifying, waiting or installing", () => {
    for (const phase of [
      "checking",
      "downloading",
      "verifying",
      "waiting_for_sync",
      "installing",
    ] as const) {
      expect(isAppUpdateBusy(stateWith({ phase }))).toBe(true);
    }
    expect(isAppUpdateBusy(stateWith({ phase: "available" }))).toBe(false);
  });

  it("opens for an available update and stays open while downloading", () => {
    expect(
      isAppUpdatePromptOpen(
        stateWith({ phase: "available", manifest: MANIFEST }),
      ),
    ).toBe(true);
    expect(
      isAppUpdatePromptOpen(
        stateWith({ phase: "downloading", manifest: MANIFEST }),
      ),
    ).toBe(true);
  });

  it('stays closed without a manifest, after "Más tarde" and for idle phases', () => {
    expect(isAppUpdatePromptOpen(stateWith({ phase: "available" }))).toBe(
      false,
    );
    expect(
      isAppUpdatePromptOpen(
        stateWith({
          phase: "available",
          manifest: MANIFEST,
          isPromptDismissed: true,
        }),
      ),
    ).toBe(false);
    expect(
      isAppUpdatePromptOpen(
        stateWith({ phase: "up_to_date", manifest: MANIFEST }),
      ),
    ).toBe(false);
  });

  it("opens on an update error but not on a check error", () => {
    const base = {
      phase: "error",
      manifest: MANIFEST,
      errorReason: "network",
    } as const;
    expect(
      isAppUpdatePromptOpen(stateWith({ ...base, errorStage: "update" })),
    ).toBe(true);
    expect(
      isAppUpdatePromptOpen(stateWith({ ...base, errorStage: "check" })),
    ).toBe(false);
  });
});

describe("describeAppUpdateStatus", () => {
  it("describes every phase", () => {
    expect(describeAppUpdateStatus(stateWith({ phase: "idle" }))).toBe(
      "Aún no se buscaron actualizaciones.",
    );
    expect(describeAppUpdateStatus(stateWith({ phase: "checking" }))).toBe(
      "Buscando actualizaciones…",
    );
    expect(describeAppUpdateStatus(stateWith({ phase: "up_to_date" }))).toBe(
      "La app está al día.",
    );
    expect(
      describeAppUpdateStatus(
        stateWith({ phase: "available", manifest: MANIFEST }),
      ),
    ).toBe("Nueva versión 2.9.0 disponible.");
    expect(
      describeAppUpdateStatus(
        stateWith({ phase: "downloading", manifest: MANIFEST }),
      ),
    ).toBe("Descargando la versión 2.9.0…");
    expect(describeAppUpdateStatus(stateWith({ phase: "verifying" }))).toBe(
      "Verificando la descarga…",
    );
    expect(
      describeAppUpdateStatus(stateWith({ phase: "waiting_for_sync" })),
    ).toBe("Esperando a que termine la sincronización…");
    expect(describeAppUpdateStatus(stateWith({ phase: "installing" }))).toBe(
      "Instalando…",
    );
    expect(
      describeAppUpdateStatus(stateWith({ phase: "needs_permission" })),
    ).toMatch(/Permite instalar actualizaciones desde Autoreas/);
  });

  it("shows the error copy for the failure reason", () => {
    expect(
      describeAppUpdateStatus(
        stateWith({ phase: "error", errorReason: "storage" }),
      ),
    ).toBe(APP_UPDATE_ERROR_COPY.storage);
  });
});
