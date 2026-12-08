import { act, renderHook } from "@testing-library/react-native";
import { INITIAL_APP_UPDATE_STATE } from "../../../../src/features/app-update/app-update.constants";
import {
  checkForUpdate,
  requestInstallPermission,
  startAppUpdate,
} from "../../../../src/features/app-update/app-update-flow.helpers";
import {
  getApkUpdater,
  isApkUpdaterAvailable,
} from "../../../../src/features/app-update/app-update-native.helpers";
import { useAppUpdateState } from "../../../../src/features/app-update/use-app-update-state";
import { useAppUpdateSettingsCard } from "../../../../src/features/app-update/ui/AppUpdateSettingsCard/use-app-update-settings-card";

jest.mock("../../../../src/features/app-update/use-app-update-state", () => ({
  useAppUpdateState: jest.fn(),
}));
jest.mock(
  "../../../../src/features/app-update/app-update-native.helpers",
  () => ({
    getApkUpdater: jest.fn(),
    isApkUpdaterAvailable: jest.fn(),
  }),
);
jest.mock(
  "../../../../src/features/app-update/app-update-flow.helpers",
  () => ({
    checkForUpdate: jest.fn(),
    requestInstallPermission: jest.fn(),
    startAppUpdate: jest.fn(),
  }),
);

/** Test fixture `MANIFEST`, shared by the cases below. */
const MANIFEST = { versionName: "2.9.0" };

describe("useAppUpdateSettingsCard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (isApkUpdaterAvailable as jest.Mock).mockReturnValue(true);
    (getApkUpdater as jest.Mock).mockReturnValue({
      getInstalledVersion: () => ({ versionName: "2.8.2", versionCode: 100 }),
    });
    (useAppUpdateState as jest.Mock).mockReturnValue(INITIAL_APP_UPDATE_STATE);
  });

  it("has no view without the native module", () => {
    (isApkUpdaterAvailable as jest.Mock).mockReturnValue(false);
    expect(
      renderHook(() => useAppUpdateSettingsCard()).result.current.view,
    ).toBeNull();
  });

  it("shows the installed version read from the native module", () => {
    const { result } = renderHook(() => useAppUpdateSettingsCard());
    expect(result.current.view?.installedLabel).toBe("Versión instalada 2.8.2");
  });

  it("runs a manual check", () => {
    const { result } = renderHook(() => useAppUpdateSettingsCard());
    act(() => result.current.handleCheck());
    expect(checkForUpdate).toHaveBeenCalledWith({ isManual: true });
  });

  it('starts the update from "Actualizar"', () => {
    (useAppUpdateState as jest.Mock).mockReturnValue({
      ...INITIAL_APP_UPDATE_STATE,
      phase: "available",
      manifest: MANIFEST,
    });
    const { result } = renderHook(() => useAppUpdateSettingsCard());
    act(() => result.current.handleAction());
    expect(startAppUpdate).toHaveBeenCalledTimes(1);
  });

  it("opens the permission setting when the permission is missing", () => {
    (useAppUpdateState as jest.Mock).mockReturnValue({
      ...INITIAL_APP_UPDATE_STATE,
      phase: "needs_permission",
      manifest: MANIFEST,
    });
    const { result } = renderHook(() => useAppUpdateSettingsCard());
    act(() => result.current.handleAction());
    expect(requestInstallPermission).toHaveBeenCalledTimes(1);
  });
});
