import { fireEvent, render } from "@testing-library/react-native";
import { type ReactNode } from "react";
import { AppUpdatePrompt } from "../../../../src/features/app-update/ui/AppUpdatePrompt/AppUpdatePrompt";
import { useAppUpdatePrompt } from "../../../../src/features/app-update/ui/AppUpdatePrompt/use-app-update-prompt";

/** Props every mocked HeroUI primitive accepts. */
interface MockPrimitiveProps {
  readonly children?: ReactNode;
  readonly className?: string;
}

jest.mock(
  "../../../../src/features/app-update/ui/AppUpdatePrompt/use-app-update-prompt",
  () => ({
    useAppUpdatePrompt: jest.fn(),
  }),
);

/** `Dialog` is reproduced because the real one renders through a portal that needs the provider. */
jest.mock("heroui-native", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react") as typeof import("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RN = require("react-native") as typeof import("react-native");
  const actual = jest.requireActual("heroui-native");

  const text = (testID: string) => {
    const Wrapped = ({
      children,
      className: _className,
      ...props
    }: MockPrimitiveProps) =>
      React.createElement(RN.Text, { testID, ...props }, children);
    Wrapped.displayName = testID;
    return Wrapped;
  };
  const DialogOpenChange = React.createContext(
    (_isOpen: boolean): void => undefined,
  );
  const DialogClose = () => {
    const onOpenChange = React.useContext(DialogOpenChange);
    return React.createElement(
      RN.Pressable,
      { testID: "dialog-close", onPress: () => onOpenChange(false) },
      null,
    );
  };
  const DialogRoot = ({
    children,
    isOpen,
    onOpenChange,
  }: MockPrimitiveProps & {
    isOpen?: boolean;
    onOpenChange?: (value: boolean) => void;
  }) =>
    isOpen === true
      ? React.createElement(
          DialogOpenChange.Provider,
          { value: onOpenChange ?? (() => undefined) },
          React.createElement(RN.View, { testID: "dialog" }, children),
        )
      : null;
  const Dialog = Object.assign(DialogRoot, {
    Close: DialogClose,
    Content: ({ children, ...props }: MockPrimitiveProps) =>
      React.createElement(
        RN.View,
        { testID: "dialog-content", ...props },
        children,
      ),
    Overlay: () => null,
    Portal: ({ children }: MockPrimitiveProps) => children,
    Title: text("dialog-title"),
  });
  const Button = Object.assign(
    ({ children, className: _className, ...props }: MockPrimitiveProps) =>
      React.createElement(
        RN.Pressable,
        { testID: "button", ...props },
        children,
      ),
    { Label: text("button-label") },
  );

  const Alert = Object.assign(
    ({ children, status }: MockPrimitiveProps & { status?: string }) =>
      React.createElement(RN.View, { testID: `alert-${status}` }, children),
    {
      Indicator: () => null,
      Content: ({ children }: MockPrimitiveProps) => children,
      Description: text("alert-description"),
    },
  );

  return {
    ...actual,
    Alert,
    Button,
    Dialog,
    Spinner: () => React.createElement(RN.View, { testID: "spinner" }),
    cn: (...classNames: string[]) => classNames.filter(Boolean).join(" "),
  };
});

/** Test fixture `handlePrimaryAction`, shared by the cases below. */
const handlePrimaryAction = jest.fn();
/** Test fixture `handleDismiss`, shared by the cases below. */
const handleDismiss = jest.fn();

/** Test fixture `OFFERED_VIEW`, shared by the cases below. */
const OFFERED_VIEW = {
  title: "Nueva versión 2.9.0 disponible",
  noteBlocks: [
    {
      id: "b0",
      kind: "heading",
      spans: [{ id: "b0s0", text: "Fixed", style: "plain" }],
    },
    {
      id: "b1",
      kind: "bullet",
      spans: [
        { id: "b1s0", text: "Covers ", style: "plain" },
        { id: "b1s1", text: "stay", style: "bold" },
      ],
    },
  ],
  importantNote: null,
  progress: null,
  notice: null,
  dismissLabel: "Más tarde",
  primaryAction: { kind: "update", label: "Actualizar" },
} as const;

describe("AppUpdatePrompt", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders nothing while closed", () => {
    (useAppUpdatePrompt as jest.Mock).mockReturnValue({
      isOpen: false,
      view: null,
      handlePrimaryAction,
      handleDismiss,
    });

    expect(render(<AppUpdatePrompt />).queryByTestId("dialog")).toBeNull();
  });

  it("shows version, notes and both answers", () => {
    (useAppUpdatePrompt as jest.Mock).mockReturnValue({
      isOpen: true,
      view: OFFERED_VIEW,
      handlePrimaryAction,
      handleDismiss,
    });

    const view = render(<AppUpdatePrompt />);

    expect(view.getByText("Nueva versión 2.9.0 disponible")).toBeOnTheScreen();
    expect(view.getByText("Fixed")).toBeOnTheScreen();
    expect(view.getByText("stay")).toBeOnTheScreen();
    expect(view.queryByTestId("update-progress")).toBeNull();
    fireEvent.press(view.getByText("Actualizar"));
    fireEvent.press(view.getByText("Más tarde"));

    expect(handlePrimaryAction).toHaveBeenCalledTimes(1);
    expect(handleDismiss).toHaveBeenCalledTimes(1);
  });

  it("never renders a notes heading larger than the dialog title", () => {
    (useAppUpdatePrompt as jest.Mock).mockReturnValue({
      isOpen: true,
      view: OFFERED_VIEW,
      handlePrimaryAction,
      handleDismiss,
    });

    expect(
      render(<AppUpdatePrompt />).getByTestId("update-note-heading").props
        .className,
    ).toMatch(/(^| )text-sm( |$)/);
  });

  it("shows the running step with its percentage and bar, and no main button", () => {
    (useAppUpdatePrompt as jest.Mock).mockReturnValue({
      isOpen: true,
      view: {
        ...OFFERED_VIEW,
        noteBlocks: [],
        dismissLabel: "Ocultar",
        primaryAction: null,
        progress: {
          label: "Descargando la versión 2.9.0",
          detail: "No cierres la app.",
          stepLabel: "Paso 1 de 3",
          percent: 42,
          barValue: { min: 0, max: 100, now: 42 },
          fillStyle: { width: "42%" },
        },
      },
      handlePrimaryAction,
      handleDismiss,
    });

    const view = render(<AppUpdatePrompt />);

    expect(view.getByText("Descargando la versión 2.9.0")).toBeOnTheScreen();
    expect(view.getByText("42 %")).toBeOnTheScreen();
    expect(view.getByText("Paso 1 de 3")).toBeOnTheScreen();
    expect(view.getByTestId("update-progress-bar").props.accessibilityValue)
      .toEqual({ min: 0, max: 100, now: 42 });
    expect(view.getByTestId("update-progress-fill").props.style).toEqual({
      width: "42%",
    });
    expect(view.queryByTestId("spinner")).toBeNull();
    expect(view.queryByText("Actualizar")).toBeNull();
    expect(view.getByText("Ocultar")).toBeOnTheScreen();
  });

  it("shows a spinner and no bar for a step without a percentage", () => {
    (useAppUpdatePrompt as jest.Mock).mockReturnValue({
      isOpen: true,
      view: {
        ...OFFERED_VIEW,
        noteBlocks: [],
        primaryAction: null,
        progress: {
          label: "Instalando",
          detail: "La app se cerrará al terminar.",
          stepLabel: "Paso 3 de 3",
          percent: null,
          barValue: null,
          fillStyle: null,
        },
      },
      handlePrimaryAction,
      handleDismiss,
    });

    const view = render(<AppUpdatePrompt />);

    expect(view.getByText("Instalando")).toBeOnTheScreen();
    expect(view.getByTestId("spinner")).toBeOnTheScreen();
    expect(view.queryByTestId("update-progress-bar")).toBeNull();
  });

  it("shows a failure as a danger alert", () => {
    (useAppUpdatePrompt as jest.Mock).mockReturnValue({
      isOpen: true,
      view: {
        ...OFFERED_VIEW,
        noteBlocks: [],
        notice: { tone: "danger", text: "La instalación se canceló." },
      },
      handlePrimaryAction,
      handleDismiss,
    });

    const view = render(<AppUpdatePrompt />);

    expect(view.getByTestId("alert-danger")).toBeOnTheScreen();
    expect(view.getByText("La instalación se canceló.")).toBeOnTheScreen();
  });

  it('treats the close control as "Más tarde"', () => {
    (useAppUpdatePrompt as jest.Mock).mockReturnValue({
      isOpen: true,
      view: OFFERED_VIEW,
      handlePrimaryAction,
      handleDismiss,
    });

    fireEvent.press(render(<AppUpdatePrompt />).getByTestId("dialog-close"));

    expect(handleDismiss).toHaveBeenCalledTimes(1);
    expect(handlePrimaryAction).not.toHaveBeenCalled();
  });

  it("keeps the dialog at a readable width", () => {
    (useAppUpdatePrompt as jest.Mock).mockReturnValue({
      isOpen: true,
      view: OFFERED_VIEW,
      handlePrimaryAction,
      handleDismiss,
    });

    expect(
      render(<AppUpdatePrompt />).getByTestId("dialog-content").props.className,
    ).toMatch(/(^| )max-w-/);
  });
});
