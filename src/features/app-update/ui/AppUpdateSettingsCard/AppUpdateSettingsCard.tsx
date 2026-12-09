import { Button, Card } from "heroui-native";
import { View } from "react-native";
import { AppText } from "../../../../components/app-text";
import { APP_UPDATE_SETTINGS_COPY } from "./app-update-settings-card.constants";
import type { AppUpdateSettingsCardContentProps } from "./app-update-settings-card.types";
import { useAppUpdateSettingsCard } from "./use-app-update-settings-card";

/** Renders the card content from its view; dumb so it can be rendered in any state. */
export function AppUpdateSettingsCardContent(
  props: Readonly<AppUpdateSettingsCardContentProps>,
) {
  const { view, onCheck, onAction } = props;

  return (
    <Card testID="app-update-settings-card">
      <Card.Header>
        <AppText className="text-xs font-semibold uppercase tracking-wider text-muted">
          {APP_UPDATE_SETTINGS_COPY.title}
        </AppText>
      </Card.Header>
      <Card.Body className="gap-3 pt-3">
        <View className="gap-1">
          <AppText className="text-sm font-medium text-foreground">
            {view.installedLabel}
          </AppText>
          <AppText className="text-xs leading-snug text-muted">
            {view.statusLine}
          </AppText>
        </View>
        <View className="flex-row justify-end gap-2">
          <Button
            size="sm"
            variant="secondary"
            isDisabled={view.isBusy}
            onPress={onCheck}
          >
            <Button.Label>{APP_UPDATE_SETTINGS_COPY.checkLabel}</Button.Label>
          </Button>
          {view.action ? (
            <Button
              size="sm"
              variant="primary"
              isDisabled={view.isBusy}
              onPress={onAction}
            >
              <Button.Label>{view.action.label}</Button.Label>
            </Button>
          ) : null}
        </View>
      </Card.Body>
    </Card>
  );
}

/** Renders the "Actualizaciones" Settings card; hidden when this build cannot update itself. */
export function AppUpdateSettingsCard() {
  const { view, handleCheck, handleAction } = useAppUpdateSettingsCard();

  if (!view) {
    return null;
  }

  return (
    <AppUpdateSettingsCardContent
      view={view}
      onCheck={handleCheck}
      onAction={handleAction}
    />
  );
}
