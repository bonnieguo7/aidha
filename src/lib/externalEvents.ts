import { dayKey } from "./habits";
import type { TaskRow } from "../types/task";

// Events read from the calendars on the phone. They're shown beside Aidha's own
// items but are read-only and never saved as tasks.
export interface ExternalEvent {
  // Unique per occurrence (a repeating event reuses its eventId).
  id: string;
  eventId: string;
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

const SAME_TIME_MINUTES = 15;

function titleWords(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !["at", "the", "with", "and", "to", "of"].includes(w));
}

// "Dinner at Crown Shy" and "Crown Shy dinner reservation" are the same thing:
// most of the shorter title's words appear in the other.
function similarTitles(a: string, b: string): boolean {
  const x = titleWords(a);
  const y = titleWords(b);
  if (x.length === 0 || y.length === 0) return a.trim().toLowerCase() === b.trim().toLowerCase();
  const [short, long] = x.length <= y.length ? [x, new Set(y)] : [y, new Set(x)];
  return short.filter((w) => long.has(w)).length / short.length > 0.5;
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
        : Math.abs(when.getTime() - start.getTime()) <= SAME_TIME_MINUTES * 60_000;
      return sameTime && similarTitles(t.title, event.title);
    });
  });
}

const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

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
