import * as Notifications from "expo-notifications";
import { useEffect } from "react";

// What a tapped check-in or debrief notification asks the chat to show.
export type NudgeKind = "checkin" | "debrief";

function kindOf(response: Notifications.NotificationResponse | null | undefined): NudgeKind | null {
  const open = response?.notification.request.content.data?.open;
  return open === "checkin" || open === "debrief" ? open : null;
}

// Calls `onOpen` when the user taps a check-in or debrief notification, whether
// the app was running or the tap launched it. `ready` gates it until there's
// somewhere to navigate to.
export function useNudgeTaps(ready: boolean, onOpen: (kind: NudgeKind) => void): void {
  useEffect(() => {
    if (!ready) return;
    try {
      const launched = kindOf(Notifications.getLastNotificationResponse());
      if (launched) {
        Notifications.clearLastNotificationResponse();
        onOpen(launched);
      }
      const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
        const kind = kindOf(response);
        if (!kind) return;
        Notifications.clearLastNotificationResponse();
        onOpen(kind);
      });
      return () => subscription.remove();
    } catch {
      // Notifications aren't available (web, or an older build) - nothing to do.
    }
    // onOpen is stable enough for this: it only navigates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
}
