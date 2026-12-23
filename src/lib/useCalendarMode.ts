import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import type { CalendarMode } from "./calendarGrid";

const KEY = "aidha.tasksCalendarMode";

// Whether the Tasks calendar shows a week or a month, as it was last left on
// this phone.
export function useCalendarMode(): [CalendarMode, (mode: CalendarMode) => void] {
  const [mode, setMode] = useState<CalendarMode>("week");

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((saved) => {
        if (saved === "month") setMode("month");
      })
      .catch(() => {});
  }, []);

  const change = useCallback((next: CalendarMode) => {
    setMode(next);
    AsyncStorage.setItem(KEY, next).catch(() => {});
  }, []);

  return [mode, change];
}
