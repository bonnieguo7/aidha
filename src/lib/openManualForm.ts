import type { NavigationProp, ParamListBase } from "@react-navigation/native";

// What the New tab can be opened with. `at` makes each opening a new one.
export type NewTabParams =
  | { open?: "checkin" | "debrief"; at?: number }
  // `from` is the tab to go back to afterwards; `day` is an ISO string.
  | { open: "manual"; at: number; from: "Today" | "Tasks"; day?: string };

// Opens the form for adding something by hand, on `day` if one is given.
// `navigation` is that of a screen inside one of the tabs.
export function openManualForm(
  navigation: { getParent: () => unknown },
  from: "Today" | "Tasks",
  day?: Date
): void {
  const params: NewTabParams = { open: "manual", at: Date.now(), from, day: day?.toISOString() };
  (navigation.getParent() as NavigationProp<ParamListBase> | undefined)?.navigate("New Task", {
    screen: "Chat",
    params,
    // Back down to the chat if an edit page is open on top of it.
    pop: true,
  });
}
