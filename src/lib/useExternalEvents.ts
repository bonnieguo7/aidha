import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchCopiedEventKeys } from "./calendarCopy";
import { fetchExternalEvents } from "./deviceCalendar";
import { linkKey, sortEvents, withoutPhoneCopies, type ExternalEvent } from "./externalEvents";
import { expireGoogleCache, fetchGoogleEvents } from "./googleCalendar";

// Calendar events touching [start, end): the phone's calendars plus a connected
// Google Calendar, each listed once. Reloads when the screen comes into view and
// when the app returns to the foreground (say, after editing in the Calendar app).
// `refresh` is for the user asking: it goes back to Google rather than using
// what was read a moment ago.
export function useExternalEvents(start: Date, end: Date): { events: ExternalEvent[]; refresh: () => Promise<void> } {
  const [events, setEvents] = useState<ExternalEvent[]>([]);
  const latest = useRef(0);
  const from = start.getTime();
  const to = end.getTime();

  const reload = useCallback(async () => {
    const id = ++latest.current;
    const [device, google, copied] = await Promise.all([
      fetchExternalEvents(new Date(from), new Date(to)),
      fetchGoogleEvents(new Date(from), new Date(to)).catch(() => []),
      fetchCopiedEventKeys(),
    ]);
    // An event Aidha has its own copy of is shown as that item instead.
    const all = [...device, ...withoutPhoneCopies(google, device)].filter((e) => !copied.has(linkKey(e)));
    if (id === latest.current) setEvents(sortEvents(all));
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

  const refresh = useCallback(() => {
    expireGoogleCache();
    return reload();
  }, [reload]);

  return { events, refresh };
}
