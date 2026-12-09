import { Button, cn, Dialog } from "heroui-native";
import { View } from "react-native";
import { AppText } from "../../../../components/app-text";
import { APP_UPDATE_PROMPT_COPY } from "./app-update-prompt.constants";
import type { AppUpdatePromptContentProps } from "./app-update-prompt.types";
import { useAppUpdatePrompt } from "./use-app-update-prompt";

/** Renders the dismiss and main actions of the update dialog. */
function AppUpdatePromptActions(props: Readonly<AppUpdatePromptContentProps>) {
  const { view, onPrimaryAction, onDismiss } = props;

  return (
    <View className={cn("flex-row justify-end gap-3")}>
      <Button onPress={onDismiss} variant="ghost">
        <Button.Label>{APP_UPDATE_PROMPT_COPY.dismissLabel}</Button.Label>
      </Button>
      {view.primaryAction ? (
        <Button onPress={onPrimaryAction} variant="primary">
          <Button.Label>{view.primaryAction.label}</Button.Label>
        </Button>
      ) : null}
    </View>
  );
}

/** Renders the version, notes and progress of the update dialog. */
function AppUpdatePromptContent(props: Readonly<AppUpdatePromptContentProps>) {
  const { view, onPrimaryAction, onDismiss } = props;

  return (
    <Dialog.Content className={cn("w-full max-w-md self-center")}>
      <Dialog.Close variant="ghost" />
      <View className={cn("mb-5 gap-1.5")}>
        <Dialog.Title>{view.title}</Dialog.Title>
        {view.notes ? (
          <Dialog.Description>{view.notes}</Dialog.Description>
        ) : null}
        {view.importantNote ? (
          <AppText className="text-sm font-semibold text-foreground">
            {view.importantNote}
          </AppText>
        ) : null}
        {view.statusLine ? (
          <AppText className="text-sm text-muted">
            {view.progressPercent === null
              ? view.statusLine
              : `${view.statusLine} ${view.progressPercent} %`}
          </AppText>
        ) : null}
      </View>
      <AppUpdatePromptActions
        view={view}
        onPrimaryAction={onPrimaryAction}
        onDismiss={onDismiss}
      />
    </Dialog.Content>
  );
}

/**
 * Renders the global update dialog. It opens when an update is available and keeps showing the
 * phase and progress while the update runs. Every dismissal route (close button, overlay) reports
 * the same "Más tarde" answer, which hides it for the app session only.
 */
export function AppUpdatePrompt() {
  const { isOpen, view, handlePrimaryAction, handleDismiss } =
    useAppUpdatePrompt();

  return (
    <Dialog isOpen={isOpen} onOpenChange={handleDismiss}>
      <Dialog.Portal>
        <Dialog.Overlay />
        {view ? (
          <AppUpdatePromptContent
            view={view}
            onPrimaryAction={handlePrimaryAction}
            onDismiss={handleDismiss}
          />
        ) : null}
      </Dialog.Portal>
    </Dialog>
  );
}
