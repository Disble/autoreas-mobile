import { act, renderHook } from "@testing-library/react-native";
import { INITIAL_APP_UPDATE_STATE } from "../../../../src/features/app-update/app-update.constants";
import {
  dismissAppUpdatePrompt,
  requestInstallPermission,
  startAppUpdate,
} from "../../../../src/features/app-update/app-update-flow.helpers";
import { useAppUpdateState } from "../../../../src/features/app-update/use-app-update-state";
import { useAppUpdatePrompt } from "../../../../src/features/app-update/ui/AppUpdatePrompt/use-app-update-prompt";

jest.mock("../../../../src/features/app-update/use-app-update-runtime", () => ({
  useAppUpdateRuntime: jest.fn(),
}));
jest.mock("../../../../src/features/app-update/use-app-update-state", () => ({
  useAppUpdateState: jest.fn(),
}));
jest.mock(
  "../../../../src/features/app-update/app-update-flow.helpers",
  () => ({
    dismissAppUpdatePrompt: jest.fn(),
    requestInstallPermission: jest.fn(),
    startAppUpdate: jest.fn(),
  }),
);

/** Test fixture `MANIFEST`, shared by the cases below. */
const MANIFEST = { versionName: "2.9.0", notes: "" };

describe("useAppUpdatePrompt", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("is closed for the initial state", () => {
    (useAppUpdateState as jest.Mock).mockReturnValue(INITIAL_APP_UPDATE_STATE);
    const { result } = renderHook(() => useAppUpdatePrompt());
    expect(result.current.isOpen).toBe(false);
    expect(result.current.view).toBeNull();
  });

  it("opens for an available update and starts it from the main action", () => {
    (useAppUpdateState as jest.Mock).mockReturnValue({
      ...INITIAL_APP_UPDATE_STATE,
      phase: "available",
      manifest: MANIFEST,
    });
    const { result } = renderHook(() => useAppUpdatePrompt());

    expect(result.current.isOpen).toBe(true);
    act(() => result.current.handlePrimaryAction());
    expect(startAppUpdate).toHaveBeenCalledTimes(1);
  });

  it("opens the permission setting from the main action when the permission is missing", () => {
    (useAppUpdateState as jest.Mock).mockReturnValue({
      ...INITIAL_APP_UPDATE_STATE,
      phase: "needs_permission",
      manifest: MANIFEST,
    });
    const { result } = renderHook(() => useAppUpdatePrompt());

    act(() => result.current.handlePrimaryAction());
    expect(requestInstallPermission).toHaveBeenCalledTimes(1);
    expect(startAppUpdate).not.toHaveBeenCalled();
  });

  it("dismisses for the session", () => {
    (useAppUpdateState as jest.Mock).mockReturnValue(INITIAL_APP_UPDATE_STATE);
    const { result } = renderHook(() => useAppUpdatePrompt());
    act(() => result.current.handleDismiss());
    expect(dismissAppUpdatePrompt).toHaveBeenCalledTimes(1);
  });
});
