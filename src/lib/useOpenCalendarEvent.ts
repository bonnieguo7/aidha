import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { draftFromEvent, spansDays } from "./calendarCopy";
import type { ExternalEvent } from "./externalEvents";
import type { TasksStackParamList } from "../navigation/types";

// Tapping a calendar event opens it in Aidha: the edit screen, or for one that
// runs over several days a page to look at it, since a copy has only one date.
export function useOpenCalendarEvent(): (event: ExternalEvent) => void {
  const navigation = useNavigation<NativeStackNavigationProp<TasksStackParamList>>();
  return (event) => {
    if (spansDays(event)) navigation.navigate("CalendarEvent", { event });
    else navigation.navigate("EditTask", { task: draftFromEvent(event) });
  };
}
