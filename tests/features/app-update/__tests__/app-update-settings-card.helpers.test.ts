import { INITIAL_APP_UPDATE_STATE } from "../../../../src/features/app-update/app-update.constants";
import type {
  AppUpdateState,
  InstalledVersion,
  UpdateManifest,
} from "../../../../src/features/app-update/app-update.types";
import { buildAppUpdateSettingsCardView } from "../../../../src/features/app-update/ui/AppUpdateSettingsCard/app-update-settings-card.helpers";

/** Test fixture `INSTALLED`, shared by the cases below. */
const INSTALLED: InstalledVersion = {
  packageName: "p",
  versionName: "2.8.2",
  versionCode: 100,
  signingCertSha256: null,
};

/** Test fixture `MANIFEST`, shared by the cases below. */
const MANIFEST = { versionName: "2.9.0", versionCode: 101 } as UpdateManifest;

/** Builds a state from the initial one. */
function stateWith(patch: Partial<AppUpdateState>): AppUpdateState {
  return { ...INITIAL_APP_UPDATE_STATE, ...patch };
}

describe("buildAppUpdateSettingsCardView", () => {
  it("shows the installed version, falling back to the native read before any check", () => {
    expect(
      buildAppUpdateSettingsCardView(stateWith({}), INSTALLED).installedLabel,
    ).toBe("Versión instalada 2.8.2");
    expect(
      buildAppUpdateSettingsCardView(stateWith({}), null).installedLabel,
    ).toBe("Versión instalada desconocida");
  });

  it("prefers the installed version of the state", () => {
    const view = buildAppUpdateSettingsCardView(
      stateWith({ installed: { ...INSTALLED, versionName: "2.9.9" } }),
      INSTALLED,
    );
    expect(view.installedLabel).toBe("Versión instalada 2.9.9");
  });

  it("is busy while checking and offers no update action", () => {
    expect(
      buildAppUpdateSettingsCardView(
        stateWith({ phase: "checking" }),
        INSTALLED,
      ),
    ).toMatchObject({
      isBusy: true,
      action: null,
      statusLine: "Buscando actualizaciones…",
    });
  });

  it('offers "Actualizar" when an update is available, even if the prompt was put off', () => {
    const view = buildAppUpdateSettingsCardView(
      stateWith({
        phase: "available",
        manifest: MANIFEST,
        isPromptDismissed: true,
      }),
      INSTALLED,
    );
    expect(view.action).toEqual({ kind: "update", label: "Actualizar" });
    expect(view.isBusy).toBe(false);
  });

  it("offers the update again after an update error but not after a failed check without update", () => {
    expect(
      buildAppUpdateSettingsCardView(
        stateWith({
          phase: "error",
          manifest: MANIFEST,
          errorReason: "network",
        }),
        INSTALLED,
      ).action,
    ).toEqual({ kind: "update", label: "Actualizar" });
    expect(
      buildAppUpdateSettingsCardView(
        stateWith({ phase: "error", errorReason: "network" }),
        INSTALLED,
      ).action,
    ).toBeNull();
  });

  it("offers the permission setting when the permission is missing", () => {
    expect(
      buildAppUpdateSettingsCardView(
        stateWith({ phase: "needs_permission", manifest: MANIFEST }),
        INSTALLED,
      ).action,
    ).toEqual({ kind: "open_permission", label: "Abrir ajustes" });
  });
});
