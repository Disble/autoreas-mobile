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
    Description: text("dialog-description"),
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

  return {
    ...actual,
    Button,
    Dialog,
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
  notes: "Mejoras",
  importantNote: null,
  statusLine: null,
  progressPercent: null,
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
    expect(view.getByText("Mejoras")).toBeOnTheScreen();
    fireEvent.press(view.getByText("Actualizar"));
    fireEvent.press(view.getByText("Más tarde"));

    expect(handlePrimaryAction).toHaveBeenCalledTimes(1);
    expect(handleDismiss).toHaveBeenCalledTimes(1);
  });

  it("shows the phase and progress and no main button while downloading", () => {
    (useAppUpdatePrompt as jest.Mock).mockReturnValue({
      isOpen: true,
      view: {
        ...OFFERED_VIEW,
        statusLine: "Descargando la versión 2.9.0…",
        progressPercent: 42,
        primaryAction: null,
      },
      handlePrimaryAction,
      handleDismiss,
    });

    const view = render(<AppUpdatePrompt />);

    expect(
      view.getByText("Descargando la versión 2.9.0… 42 %"),
    ).toBeOnTheScreen();
    expect(view.queryByText("Actualizar")).toBeNull();
    expect(view.getByText("Más tarde")).toBeOnTheScreen();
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
