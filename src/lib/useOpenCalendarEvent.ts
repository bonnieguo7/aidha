import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { draftFromEvent, spansDays } from "./calendarCopy";
import { openExternalEvent } from "./deviceCalendar";
import type { ExternalEvent } from "./externalEvents";
import type { TasksStackParamList } from "../navigation/types";

// Tapping a calendar event opens it in Aidha's edit screen.
export function useOpenCalendarEvent(): (event: ExternalEvent) => void {
  const navigation = useNavigation<NativeStackNavigationProp<TasksStackParamList>>();
  return (event) => {
    if (spansDays(event)) openExternalEvent(event);
    else navigation.navigate("EditTask", { task: draftFromEvent(event) });
  };
}
