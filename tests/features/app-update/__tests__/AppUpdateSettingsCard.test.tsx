import { fireEvent, render } from "@testing-library/react-native";
import {
  AppUpdateSettingsCard,
  AppUpdateSettingsCardContent,
} from "../../../../src/features/app-update/ui/AppUpdateSettingsCard/AppUpdateSettingsCard";
import type { AppUpdateSettingsCardView } from "../../../../src/features/app-update/ui/AppUpdateSettingsCard/app-update-settings-card.types";
import { useAppUpdateSettingsCard } from "../../../../src/features/app-update/ui/AppUpdateSettingsCard/use-app-update-settings-card";

jest.mock(
  "../../../../src/features/app-update/ui/AppUpdateSettingsCard/use-app-update-settings-card",
  () => ({
    useAppUpdateSettingsCard: jest.fn(),
  }),
);

/** Card view fixture `IDLE_VIEW`. */
const IDLE_VIEW: AppUpdateSettingsCardView = {
  installedLabel: "Versión instalada 2.8.2",
  statusLine: "La app está al día.",
  isBusy: false,
  action: null,
};

/** Card view fixture `UPDATE_VIEW`. */
const UPDATE_VIEW: AppUpdateSettingsCardView = {
  installedLabel: "Versión instalada 2.8.2",
  statusLine: "Nueva versión 2.9.0 disponible.",
  isBusy: false,
  action: { kind: "update", label: "Actualizar" },
};

/** Card view fixture `BUSY_VIEW`. */
const BUSY_VIEW: AppUpdateSettingsCardView = {
  installedLabel: "Versión instalada 2.8.2",
  statusLine: "Buscando…",
  isBusy: true,
  action: null,
};

/** Test fixture `onCheck`, shared by the cases below. */
const onCheck = jest.fn();
/** Test fixture `onAction`, shared by the cases below. */
const onAction = jest.fn();

describe("AppUpdateSettingsCard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders nothing when this build cannot update itself", () => {
    (useAppUpdateSettingsCard as jest.Mock).mockReturnValue({
      view: null,
      handleCheck: onCheck,
      handleAction: onAction,
    });
    expect(
      render(<AppUpdateSettingsCard />).queryByTestId(
        "app-update-settings-card",
      ),
    ).toBeNull();
  });

  it("shows the title, version, status and runs a manual check", () => {
    const view = render(
      <AppUpdateSettingsCardContent
        view={IDLE_VIEW}
        onCheck={onCheck}
        onAction={onAction}
      />,
    );

    expect(view.getByText("Actualizaciones")).toBeOnTheScreen();
    expect(view.getByText("Versión instalada 2.8.2")).toBeOnTheScreen();
    expect(view.getByText("La app está al día.")).toBeOnTheScreen();
    expect(view.queryByText("Actualizar")).toBeNull();
    fireEvent.press(view.getByText("Buscar actualizaciones"));
    expect(onCheck).toHaveBeenCalledTimes(1);
  });

  it('offers "Actualizar" when an update is available', () => {
    const view = render(
      <AppUpdateSettingsCardContent
        view={UPDATE_VIEW}
        onCheck={onCheck}
        onAction={onAction}
      />,
    );

    fireEvent.press(view.getByText("Actualizar"));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("does not run a check while busy", () => {
    const view = render(
      <AppUpdateSettingsCardContent
        view={BUSY_VIEW}
        onCheck={onCheck}
        onAction={onAction}
      />,
    );

    fireEvent.press(view.getByText("Buscar actualizaciones"));
    expect(onCheck).not.toHaveBeenCalled();
  });
});
