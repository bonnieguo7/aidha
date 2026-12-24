import { Alert, Platform } from "react-native";

// react-native-web's Alert.alert is a no-op, so route through window.confirm on web.
export function confirmDelete(message: string): Promise<boolean> {
  return confirm("Delete task", message, "Delete");
}

export function confirmSignOut(): Promise<boolean> {
  return confirm("Sign out?", "Your tasks and habits will be here when you sign back in.", "Sign out");
}

function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === "web") {
    return Promise.resolve(window.confirm(message));
  }

  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: action, style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}
