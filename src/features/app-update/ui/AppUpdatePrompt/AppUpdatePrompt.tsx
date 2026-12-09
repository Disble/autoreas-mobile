import { Alert, Button, cn, Dialog, Spinner } from "heroui-native";
import { ScrollView, View } from "react-native";
import { AppText } from "../../../../components/app-text";
import { DialogHeader } from "../../../../components/dialog-header";
import {
  RELEASE_NOTE_BLOCK_CLASSES,
  RELEASE_NOTE_SPAN_CLASSES,
} from "./app-update-prompt.constants";
import type {
  AppUpdatePromptContentProps,
  AppUpdatePromptNoteProps,
  AppUpdatePromptNotesProps,
  AppUpdatePromptProgressProps,
} from "./app-update-prompt.types";
import { useAppUpdatePrompt } from "./use-app-update-prompt";

/** Renders one release-notes line with its bold and code runs. */
function AppUpdatePromptNote(props: Readonly<AppUpdatePromptNoteProps>) {
  const { block } = props;
  const text = (
    <AppText
      testID={`update-note-${block.kind}`}
      className={cn(RELEASE_NOTE_BLOCK_CLASSES[block.kind])}
    >
      {block.spans.map((span) => (
        <AppText
          key={span.id}
          className={cn(RELEASE_NOTE_SPAN_CLASSES[span.style])}
        >
          {span.text}
        </AppText>
      ))}
    </AppText>
  );

  if (block.kind !== "bullet") {
    return text;
  }

  return (
    <View className={cn("flex-row gap-2")}>
      <AppText className={cn("text-sm leading-5 text-muted")}>•</AppText>
      {text}
    </View>
  );
}

/** Renders the release notes in a scrolling area, so long notes never push the buttons away. */
function AppUpdatePromptNotes(props: Readonly<AppUpdatePromptNotesProps>) {
  const { blocks } = props;

  return (
    <ScrollView className={cn("max-h-64")} contentContainerClassName="gap-2">
      {/* eslint-disable-next-line react-doctor/rn-no-scrollview-mapped-list -- a release section is a dozen short lines; a virtualized list inside a dialog buys nothing */}
      {blocks.map((block) => (
        <AppUpdatePromptNote key={block.id} block={block} />
      ))}
    </ScrollView>
  );
}

/** Renders the running step: its name, its percentage and bar or a spinner, and what to expect. */
function AppUpdatePromptProgress(
  props: Readonly<AppUpdatePromptProgressProps>,
) {
  const { progress } = props;

  return (
    <View
      testID="update-progress"
      className={cn("gap-3 rounded-2xl bg-surface-secondary p-4")}
    >
      <View className={cn("flex-row items-center gap-3")}>
        {progress.percent === null ? <Spinner size="sm" /> : null}
        <AppText
          className={cn("flex-1 text-base font-semibold text-foreground")}
        >
          {progress.label}
        </AppText>
        {progress.percent === null ? null : (
          <AppText className={cn("text-base font-semibold text-foreground")}>
            {`${progress.percent} %`}
          </AppText>
        )}
      </View>
      {progress.barValue === null ? null : (
        <View
          testID="update-progress-bar"
          accessibilityRole="progressbar"
          accessibilityValue={progress.barValue}
          className={cn("h-2 overflow-hidden rounded-full bg-default")}
        >
          <View
            testID="update-progress-fill"
            className={cn("h-full rounded-full bg-accent")}
            style={progress.fillStyle}
          />
        </View>
      )}
      <View className={cn("gap-1")}>
        <AppText className={cn("text-xs font-medium text-reading")}>
          {progress.stepLabel}
        </AppText>
        <AppText className={cn("text-sm leading-5 text-muted")}>
          {progress.detail}
        </AppText>
      </View>
    </View>
  );
}

/** Renders the dismiss and main actions of the update dialog. */
function AppUpdatePromptActions(props: Readonly<AppUpdatePromptContentProps>) {
  const { view, onPrimaryAction, onDismiss } = props;

  return (
    <View className={cn("flex-row justify-end gap-3")}>
      <Button onPress={onDismiss} variant="ghost">
        <Button.Label>{view.dismissLabel}</Button.Label>
      </Button>
      {view.primaryAction ? (
        <Button onPress={onPrimaryAction} variant="primary">
          <Button.Label>{view.primaryAction.label}</Button.Label>
        </Button>
      ) : null}
    </View>
  );
}

/** Renders the header, then the notes, the running step or a notice, then the actions. */
function AppUpdatePromptContent(props: Readonly<AppUpdatePromptContentProps>) {
  const { view, onPrimaryAction, onDismiss } = props;

  return (
    <Dialog.Content
      isSwipeable={false}
      className={cn("w-full max-w-md gap-4 self-center")}
    >
      <DialogHeader title={view.title} />
      {view.importantNote ? (
        <AppText className={cn("text-sm font-semibold text-foreground")}>
          {view.importantNote}
        </AppText>
      ) : null}
      {view.noteBlocks.length > 0 ? (
        <AppUpdatePromptNotes blocks={view.noteBlocks} />
      ) : null}
      {view.progress ? (
        <AppUpdatePromptProgress progress={view.progress} />
      ) : null}
      {view.notice ? (
        <Alert status={view.notice.tone}>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{view.notice.text}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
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
 * running step while the update runs. Every dismissal route (close button, overlay) reports the
 * same answer as the dismiss button, which hides it for the app session only. Dragging is off
 * because the notes scroll.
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
