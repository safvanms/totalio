import { Alert } from "react-native";

/**
 * The website's ConfirmDialog, as the platform's own alert. Resolves true when
 * the person confirms. Destructive actions get the red button style on iOS.
 */
export function confirm(opts: { title: string; message?: string; confirmLabel?: string; cancelLabel?: string; destructive?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      opts.title,
      opts.message,
      [
        { text: opts.cancelLabel ?? "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: opts.confirmLabel ?? "Confirm", style: opts.destructive ? "destructive" : "default", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
