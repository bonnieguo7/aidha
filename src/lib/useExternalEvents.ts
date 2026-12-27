import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchCopiedEventKeys } from "./calendarCopy";
import { fetchExternalEvents } from "./deviceCalendar";
import { linkKey, sortEvents, withoutHidden, withoutPhoneCopies, type ExternalEvent } from "./externalEvents";
import { expireGoogleCache, fetchGoogleEvents } from "./googleCalendar";
import { fetchHiddenEvents, onHiddenEventsChange } from "./hiddenEvents";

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
    const [device, google, copied, hidden] = await Promise.all([
      fetchExternalEvents(new Date(from), new Date(to)),
      fetchGoogleEvents(new Date(from), new Date(to)).catch(() => []),
      fetchCopiedEventKeys(),
      fetchHiddenEvents(),
    ]);
    // An event Aidha has its own copy of is shown as that item instead.
    // Removed ones are left out last, so a phone event still stands for its Google twin.
    const all = withoutHidden([...device, ...withoutPhoneCopies(google, device)], hidden).filter(
      (e) => !copied.has(linkKey(e))
    );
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

  // Removed from the list being looked at, so there's no coming back to reload it.
  useEffect(() => onHiddenEventsChange(reload), [reload]);

  const refresh = useCallback(() => {
    expireGoogleCache();
    return reload();
  }, [reload]);

  return { events, refresh };
}
