import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchExternalEvents } from "./deviceCalendar";
import type { ExternalEvent } from "./externalEvents";

// The phone's calendar events touching [start, end). Reloads when the screen
// comes into view and when the app returns to the foreground (say, after
// editing in the Calendar app).
export function useExternalEvents(start: Date, end: Date): { events: ExternalEvent[]; reload: () => Promise<void> } {
  const [events, setEvents] = useState<ExternalEvent[]>([]);
  const latest = useRef(0);
  const from = start.getTime();
  const to = end.getTime();

  const reload = useCallback(async () => {
    const id = ++latest.current;
    const next = await fetchExternalEvents(new Date(from), new Date(to));
    if (id === latest.current) setEvents(next);
  }, [from, to]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") reload();
    });
    return () => subscription.remove();
  }, [reload]);

  return { events, reload };
}
