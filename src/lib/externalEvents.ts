import {
  googleSeriesKey,
  isHiddenEvent,
  SAME_TIME_WINDOW_MINUTES,
  similarTitles,
  type CalendarEvent,
  type HiddenEvent,
} from "../../supabase/functions/_shared/googleCalendar";
import { dayKey } from "./habits";
import type { TaskRow } from "../types/task";

// Events read from the calendars on the phone, and from a connected Google
// Calendar. They're shown beside Aidha's own items but are read-only and never
// saved as tasks.
export interface ExternalEvent {
  // Unique per occurrence (a repeating event reuses its eventId).
  id: string;
  eventId: string;
  // Where it was read from.
  source: "device" | "google";
  // Opens a Google event in Google Calendar.
  url: string | null;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  recurring: boolean;
  location: string | null;
  calendarTitle: string;
  color: string | null;
}

// The fields used from the calendar library's events, so this file doesn't need
// the native module (or its types) to be loaded.
export interface RawCalendarEvent {
  id: string;
  calendarId: string;
  title?: string | null;
  startDate: string | Date;
  endDate: string | Date;
  allDay?: boolean;
  location?: string | null;
  status?: string | null;
  recurrenceRule?: unknown;
}

export interface CalendarInfo {
  id: string;
  title: string;
  color: string | null;
}

// Null for cancelled events and ones without a usable time.
export function toExternalEvent(raw: RawCalendarEvent, calendar: CalendarInfo | undefined): ExternalEvent | null {
  if (raw.status === "canceled") return null;
  const start = new Date(raw.startDate);
  const end = new Date(raw.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return {
    id: `${raw.id}@${start.getTime()}`,
    eventId: raw.id,
    source: "device",
    url: null,
    title: raw.title?.trim() || "(No title)",
    start: start.toISOString(),
    end: end.toISOString(),
    allDay: Boolean(raw.allDay),
    recurring: Boolean(raw.recurrenceRule),
    location: raw.location?.trim() || null,
    calendarTitle: calendar?.title ?? "Calendar",
    color: calendar?.color ?? null,
  };
}

function overlaps(event: ExternalEvent, from: Date, to: Date): boolean {
  const start = new Date(event.start).getTime();
  const end = Math.max(new Date(event.end).getTime(), start + 1);
  return start < to.getTime() && end > from.getTime();
}

// Names the calendar entry an Aidha copy came from. One occurrence of a
// repeating event, or the whole of any other - which then stays linked if the
// calendar moves it.
export function linkKey(event: ExternalEvent): string {
  if (event.source === "google") return event.id;
  return event.recurring ? `${event.eventId}@${event.start}` : event.eventId;
}

// Names a repeating event as a whole; null for one that doesn't repeat.
export function seriesKey(event: ExternalEvent): string | null {
  if (!event.recurring) return null;
  return event.source === "google" ? googleSeriesKey(event.id) : event.eventId;
}

// Leaves out the events the user removed from Aidha.
export function withoutHidden(events: ExternalEvent[], hidden: HiddenEvent[]): ExternalEvent[] {
  if (hidden.length === 0) return events;
  return events.filter(
    (e) =>
      !isHiddenEvent(
        { key: linkKey(e), seriesKey: seriesKey(e), title: e.title, start: e.start, allDay: e.allDay },
        hidden
      )
  );
}

// All-day events first, then by start time.
export function sortEvents(events: ExternalEvent[]): ExternalEvent[] {
  return [...events].sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
}

// Everything touching that local day, including events that began before it.
export function eventsOnDay(events: ExternalEvent[], day: Date): ExternalEvent[] {
  const from = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const to = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  return sortEvents(events.filter((e) => overlaps(e, from, to)));
}

// Whether an event's part on `day` has already happened. One that spans days is
// over on each as that day ends.
export function isEventOver(event: Pick<ExternalEvent, "end">, day: Date, now: Date): boolean {
  const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  return Math.min(new Date(event.end).getTime(), dayEnd) <= now.getTime();
}

// The days (as "YYYY-MM-DD") an event covers, for calendar dots.
export function coveredDays(events: ExternalEvent[]): Set<string> {
  const days = new Set<string>();
  for (const event of events) {
    const start = new Date(event.start);
    const last = new Date(Math.max(new Date(event.end).getTime() - 1, start.getTime()));
    for (
      let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()), i = 0;
      d <= last && i < 62;
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), i++
    ) {
      days.add(dayKey(d));
    }
  }
  return days;
}

// Drops calendar events that are already in Aidha - about the same time with a
// matching title - so nothing is listed twice. Aidha's copy is the one kept.
export function withoutDuplicates(events: ExternalEvent[], tasks: TaskRow[]): ExternalEvent[] {
  const timed = tasks.filter((t) => t.datetime);
  return events.filter((event) => {
    const start = new Date(event.start);
    return !timed.some((t) => {
      const when = new Date(t.datetime!);
      const sameTime = event.allDay
        ? dayKey(when) === dayKey(start)
        : Math.abs(when.getTime() - start.getTime()) <= SAME_TIME_WINDOW_MINUTES * 60_000;
      return sameTime && similarTitles(t.title, event.title);
    });
  });
}

// A Google event as shown in the app. All-day events arrive as plain dates and
// become local midnights, so they cover the same days on any phone.
export function fromGoogleEvent(event: CalendarEvent): ExternalEvent | null {
  const localDate = (date: string) => new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  const start = event.allDay ? localDate(event.start) : new Date(event.start);
  const end = event.allDay ? localDate(event.end) : new Date(event.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return {
    id: event.id,
    eventId: event.id,
    source: "google",
    url: event.url,
    title: event.title,
    start: start.toISOString(),
    end: end.toISOString(),
    allDay: event.allDay,
    recurring: event.recurring,
    location: event.location,
    calendarTitle: event.calendarTitle,
    color: event.color,
  };
}

// Google events that aren't already shown from the phone's own calendars. When
// Google is also added to the iPhone, every event would otherwise appear twice;
// the phone's copy is kept.
export function withoutPhoneCopies(google: ExternalEvent[], device: ExternalEvent[]): ExternalEvent[] {
  return google.filter(
    (g) =>
      !device.some((d) => {
        const sameTime = g.allDay
          ? d.allDay && dayKey(new Date(d.start)) === dayKey(new Date(g.start))
          : !d.allDay && Math.abs(new Date(d.start).getTime() - new Date(g.start).getTime()) <= SAME_TIME_WINDOW_MINUTES * 60_000;
        return sameTime && similarTitles(d.title, g.title);
      })
  );
}

const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

const DAY_MS = 86_400_000;

// Longer than a day: a trip or a conference, rather than an appointment.
export function spansDays(event: Pick<ExternalEvent, "start" | "end">): boolean {
  return new Date(event.end).getTime() - new Date(event.start).getTime() > DAY_MS;
}

// "Day 2 of 3" for an event that runs over several days; null for any other,
// including one that just crosses midnight.
export function tripDay(event: ExternalEvent, day: Date): string | null {
  if (!spansDays(event)) return null;
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const first = midnight(new Date(event.start));
  // Rounded, since a day with a clock change isn't 24 hours.
  const count = (to: Date) => Math.round((midnight(to) - first) / DAY_MS) + 1;
  const total = count(new Date(new Date(event.end).getTime() - 1));
  return total > 1 ? `Day ${count(day)} of ${total}` : null;
}

// The same with the time it starts or ends, on the days it does.
export function tripLabel(event: ExternalEvent, day: Date): string | null {
  const which = tripDay(event, day);
  if (!which) return null;
  const time = timeLabel(event, day);
  return time === "All day" ? which : `${which} · ${time.charAt(0).toLowerCase()}${time.slice(1)}`;
}

// When an event starts and ends, in full, for its own page. All-day events have
// no times, and their stored end is just past the last day.
export function rangeLabels(event: ExternalEvent): { from: string; to: string } {
  const label = (d: Date) =>
    d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) +
    (event.allDay ? "" : `, ${clock(d)}`);
  const end = new Date(event.end);
  return { from: label(new Date(event.start)), to: label(event.allDay ? new Date(end.getTime() - 1) : end) };
}

// How an event's time reads on a given day.
export function timeLabel(event: ExternalEvent, day: Date): string {
  if (event.allDay) return "All day";
  const start = new Date(event.start);
  const end = new Date(event.end);
  const startsToday = dayKey(start) === dayKey(day);
  const endsToday = dayKey(new Date(Math.max(end.getTime() - 1, start.getTime()))) === dayKey(day);
  if (!startsToday && !endsToday) return "All day";
  if (!startsToday) return `Until ${clock(end)}`;
  if (!endsToday) return `From ${clock(start)}`;
  return end > start ? `${clock(start)} - ${clock(end)}` : clock(start);
}
