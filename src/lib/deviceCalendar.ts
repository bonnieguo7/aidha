import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { Alert, Linking, Platform } from "react-native";
import { sortEvents, timeLabel, toExternalEvent, type ExternalEvent } from "./externalEvents";

// The only file that talks to the phone's calendar, and only ever to read it.
// (Google Calendar, read through the server, is in googleCalendar.ts.)
//
// The calendar library throws as soon as it's loaded in an app that was built
// without it, so it's loaded only after checking its native modules are there -
// an older build keeps working and just says calendar sync needs an update.
type CalendarLibrary = typeof import("expo-calendar");

let library: CalendarLibrary | null | undefined;

function calendarLibrary(): CalendarLibrary | null {
  if (library !== undefined) return library;
  const available =
    Platform.OS !== "web" &&
    requireOptionalNativeModule("CalendarNext") !== null &&
    requireOptionalNativeModule("ExpoCalendar") !== null;
  library = available ? (require("expo-calendar") as CalendarLibrary) : null;
  return library;
}

export type CalendarAccess = "unavailable" | "undetermined" | "granted" | "denied";

function accessFrom(response: { granted: boolean; canAskAgain: boolean }): CalendarAccess {
  if (response.granted) return "granted";
  return response.canAskAgain ? "undetermined" : "denied";
}

export async function getCalendarAccess(): Promise<CalendarAccess> {
  const calendar = calendarLibrary();
  if (!calendar) return "unavailable";
  try {
    return accessFrom(await calendar.getCalendarPermissions());
  } catch {
    return "unavailable";
  }
}

export async function requestCalendarAccess(): Promise<CalendarAccess> {
  const calendar = calendarLibrary();
  if (!calendar) return "unavailable";
  try {
    return accessFrom(await calendar.requestCalendarPermissions());
  } catch {
    return "denied";
  }
}

export interface DeviceCalendar {
  id: string;
  title: string;
  color: string | null;
  // The account it belongs to ("iCloud", "Gmail").
  account: string | null;
  shown: boolean;
}

const HIDDEN_KEY = "aidha.hiddenCalendars";

// Which calendars the user switched off. Kept on this phone only. Null means
// they've never chosen.
async function readHidden(): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(HIDDEN_KEY);
    return raw ? (JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

// Every event calendar on the phone, with whether Aidha shows it. Until the
// user chooses, public holiday calendars start off and everything else on.
export async function listDeviceCalendars(): Promise<DeviceCalendar[]> {
  const calendar = calendarLibrary();
  if (!calendar) return [];
  const [all, hidden] = await Promise.all([calendar.getCalendars(calendar.EntityTypes.EVENT), readHidden()]);
  return all
    .map((c) => ({
      id: c.id,
      title: c.title,
      color: c.color ?? null,
      account: c.source?.name ?? null,
      shown: hidden ? !hidden.includes(c.id) : !/holiday/i.test(c.title),
    }))
    .sort((a, b) => (a.account ?? "").localeCompare(b.account ?? "") || a.title.localeCompare(b.title));
}

export async function saveShownCalendars(calendars: DeviceCalendar[]): Promise<void> {
  await AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify(calendars.filter((c) => !c.shown).map((c) => c.id)));
}

// Events from the shown calendars that touch [start, end). Empty without access,
// or if reading fails - the app's own items still show.
export async function fetchExternalEvents(start: Date, end: Date): Promise<ExternalEvent[]> {
  const calendar = calendarLibrary();
  if (!calendar || (await getCalendarAccess()) !== "granted") return [];
  try {
    const shown = (await listDeviceCalendars()).filter((c) => c.shown);
    if (shown.length === 0) return [];
    const byId = new Map(shown.map((c) => [c.id, c]));
    const raw = await calendar.listEvents(
      shown.map((c) => c.id),
      start,
      end
    );
    return sortEvents(
      raw
        .map((event) => toExternalEvent(event, byId.get(event.calendarId)))
        .filter((e): e is ExternalEvent => e !== null)
    );
  } catch (err) {
    console.error("deviceCalendar: couldn't read events", err);
    return [];
  }
}

// Shows the event in the phone's own event view (a Google event in Google
// Calendar); if that isn't possible, its details in a simple dialog.
export async function openExternalEvent(event: ExternalEvent): Promise<void> {
  const calendar = calendarLibrary();
  try {
    if (event.source === "google") {
      if (!event.url) throw new Error("no link");
      await Linking.openURL(event.url);
      return;
    }
    if (!calendar) throw new Error("unavailable");
    const found = await calendar.ExpoCalendarEvent.get(event.eventId);
    const occurrence = event.recurring ? found.getOccurrenceSync({ instanceStartDate: new Date(event.start) }) : found;
    await occurrence.openInCalendar();
  } catch {
    const day = new Date(event.start);
    Alert.alert(
      event.title,
      [
        `${day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}, ${timeLabel(event, day)}`,
        event.location,
        `From ${event.calendarTitle}`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
}
