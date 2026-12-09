import { requireOptionalNativeModule } from "expo-modules-core";
import {
  getApkUpdater,
  isApkUpdaterAvailable,
  subscribeDownloadProgress,
  subscribeInstallStatus,
} from "../../../../src/features/app-update/app-update-native.helpers";

jest.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: jest.fn(),
}));

/** Test fixture `mockRequire`, shared by the cases below. */
const mockRequire = requireOptionalNativeModule as jest.Mock;

describe("app-update native wrapper", () => {
  beforeEach(() => {
    mockRequire.mockReset();
  });

  it("asks for the ApkUpdater module by name", () => {
    mockRequire.mockReturnValue({});
    getApkUpdater();
    expect(mockRequire).toHaveBeenCalledWith("ApkUpdater");
  });

  it("reports the updater as unavailable when the module is missing", () => {
    mockRequire.mockReturnValue(null);
    expect(getApkUpdater()).toBeNull();
    expect(isApkUpdaterAvailable()).toBe(false);
    expect(subscribeDownloadProgress(jest.fn())).toBeNull();
    expect(subscribeInstallStatus(jest.fn())).toBeNull();
  });

  it("subscribes to the two events and returns a remover", () => {
    const remove = jest.fn();
    const addListener = jest.fn(() => ({ remove }));
    mockRequire.mockReturnValue({ addListener });
    const onProgress = jest.fn();
    const onStatus = jest.fn();

    const progressSub = subscribeDownloadProgress(onProgress);
    const statusSub = subscribeInstallStatus(onStatus);

    expect(addListener).toHaveBeenCalledWith("onDownloadProgress", onProgress);
    expect(addListener).toHaveBeenCalledWith("onInstallStatus", onStatus);
    progressSub?.();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(statusSub).toEqual(expect.any(Function));
  });
});
