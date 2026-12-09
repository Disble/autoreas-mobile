import { cn, Dialog } from "heroui-native";
import { View } from "react-native";
import type { DialogHeaderProps } from "./dialog-header.types";

/**
 * Renders the title and the close button of a dialog on one row: the title takes the free width
 * and the close button sits at the top end. `Dialog.Close` placed alone above the title takes a
 * row of its own, which pushes the title down and leaves the button with its own inset.
 */
export function DialogHeader(props: Readonly<DialogHeaderProps>) {
  const { title } = props;

  return (
    <View className={cn("flex-row items-start gap-3")}>
      <Dialog.Title className={cn("flex-1")}>{title}</Dialog.Title>
      <Dialog.Close variant="ghost" hitSlop={6} className={cn("self-start")} />
    </View>
  );
}
