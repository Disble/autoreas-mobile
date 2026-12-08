import { renderHook } from "@testing-library/react-native";
import { addNetworkStateListener } from "expo-network";
import { AppState, type AppStateStatus } from "react-native";
import {
  checkForUpdate,
  recheckInstallPermission,
} from "../../../../src/features/app-update/app-update-flow.helpers";
import { isApkUpdaterAvailable } from "../../../../src/features/app-update/app-update-native.helpers";
import { useAppUpdateRuntime } from "../../../../src/features/app-update/use-app-update-runtime";

jest.mock("expo-network", () => ({ addNetworkStateListener: jest.fn() }));
jest.mock(
  "../../../../src/features/app-update/app-update-flow.helpers",
  () => ({
    checkForUpdate: jest.fn(async () => undefined),
    recheckInstallPermission: jest.fn(async () => undefined),
  }),
);
jest.mock(
  "../../../../src/features/app-update/app-update-native.helpers",
  () => ({
    isApkUpdaterAvailable: jest.fn(() => true),
  }),
);

/** Test fixture `appStateHandler`, shared by the cases below. */
let appStateHandler: (state: AppStateStatus) => void;
/** Test fixture `networkHandler`, shared by the cases below. */
let networkHandler: (state: { isConnected?: boolean }) => void;
/** Test fixture `removeAppState`, shared by the cases below. */
const removeAppState = jest.fn();
/** Test fixture `removeNetwork`, shared by the cases below. */
const removeNetwork = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (isApkUpdaterAvailable as jest.Mock).mockReturnValue(true);
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_type, handler) => {
      appStateHandler = handler as (state: AppStateStatus) => void;
      return { remove: removeAppState } as never;
    });
  (addNetworkStateListener as jest.Mock).mockImplementation((handler) => {
    networkHandler = handler;
    return { remove: removeNetwork };
  });
});

describe("useAppUpdateRuntime", () => {
  it("checks once on bootstrap, automatically", () => {
    renderHook(() => useAppUpdateRuntime());
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    expect(checkForUpdate).toHaveBeenCalledWith({ isManual: false });
  });

  it("checks and re-checks the permission when the app returns to the foreground", () => {
    renderHook(() => useAppUpdateRuntime());
    (checkForUpdate as jest.Mock).mockClear();

    appStateHandler("background");
    expect(checkForUpdate).not.toHaveBeenCalled();

    appStateHandler("active");
    expect(checkForUpdate).toHaveBeenCalledWith({ isManual: false });
    expect(recheckInstallPermission).toHaveBeenCalledTimes(1);
  });

  it("checks only when the network comes back, not on the first or a repeated connected event", () => {
    renderHook(() => useAppUpdateRuntime());
    (checkForUpdate as jest.Mock).mockClear();

    networkHandler({ isConnected: true });
    networkHandler({ isConnected: true });
    expect(checkForUpdate).not.toHaveBeenCalled();

    networkHandler({ isConnected: false });
    networkHandler({ isConnected: true });
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it("removes both listeners on unmount", () => {
    const { unmount } = renderHook(() => useAppUpdateRuntime());
    unmount();
    expect(removeAppState).toHaveBeenCalledTimes(1);
    expect(removeNetwork).toHaveBeenCalledTimes(1);
  });

  it("registers nothing when the native module is missing", () => {
    (isApkUpdaterAvailable as jest.Mock).mockReturnValue(false);
    renderHook(() => useAppUpdateRuntime());
    expect(checkForUpdate).not.toHaveBeenCalled();
    expect(AppState.addEventListener).not.toHaveBeenCalled();
    expect(addNetworkStateListener).not.toHaveBeenCalled();
  });
});
