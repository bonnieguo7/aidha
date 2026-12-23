import { linkKey, type ExternalEvent } from "./externalEvents";
import { supabase } from "./supabase";
import type { TaskRow } from "../types/task";

// Calendars are only ever read, so editing an event means keeping Aidha's own
// copy of it. Opening an event shows a draft; the copy is saved on the first
// change, and from then on it stands in for the calendar's entry.

const DAY_MS = 86_400_000;
// An all-day event has no time: its copy starts at 9 and stays current until
// the evening (a past event is archived once it ends).
const ALL_DAY_START_HOUR = 9;
const ALL_DAY_MINUTES = 12 * 60;

// Longer than a day. An Aidha item has a single date, so a copy would lose the
// other days - these open in the calendar instead.
export function spansDays(event: ExternalEvent): boolean {
  return new Date(event.end).getTime() - new Date(event.start).getTime() > DAY_MS;
}

// What the edit screen shows for an event that has no copy yet. Nothing is saved.
export function draftFromEvent(event: ExternalEvent): TaskRow {
  const start = new Date(event.start);
  if (event.allDay) start.setHours(ALL_DAY_START_HOUR, 0, 0, 0);
  const minutes = event.allDay
    ? ALL_DAY_MINUTES
    : Math.round((new Date(event.end).getTime() - start.getTime()) / 60_000);
  const key = linkKey(event);

  return {
    id: `calendar:${key}`,
    user_id: "",
    raw_input: event.title,
    type: "event",
    title: event.title,
    datetime: start.toISOString(),
    date_certainty: "exact",
    location_raw_text: event.location,
    location_place_type: event.location ? "known_place" : null,
    recurring_frequency: null,
    recurring_detail: null,
    priority: null,
    requires_downtime: false,
    duration_minutes: minutes > 0 ? minutes : null,
    notes: null,
    is_completed: false,
    completed_at: null,
    latitude: null,
    longitude: null,
    resolved_address: null,
    departure_origin_label: null,
    travel_duration_minutes: null,
    travel_directions_summary: null,
    leaving_by: null,
    leaving_notification_id: null,
    leaving_by_error: false,
    live_activity_started_at: null,
    datetime_notification_id: null,
    created_at: new Date().toISOString(),
    external_event_id: key,
    calendar_draft: event,
  };
}

// Saves the draft as Aidha's copy. If one already exists (a list that hadn't
// refreshed yet), that one is returned instead.
export async function saveCalendarCopy(draft: TaskRow): Promise<TaskRow> {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) throw new Error("Sign in again to save this.");

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      user_id: auth.session.user.id,
      raw_input: draft.raw_input,
      type: draft.type,
      title: draft.title,
      datetime: draft.datetime,
      date_certainty: draft.date_certainty,
      location_raw_text: draft.location_raw_text,
      location_place_type: draft.location_place_type,
      duration_minutes: draft.duration_minutes,
      requires_downtime: false,
      external_event_id: draft.external_event_id,
    })
    .select()
    .single();
  if (!error) return data as TaskRow;

  // 23505: the unique index - there's a copy already.
  if (error.code === "23505") {
    const existing = await supabase.from("tasks").select("*").eq("external_event_id", draft.external_event_id!).single();
    if (!existing.error) return existing.data as TaskRow;
  }
  throw new Error(error.message);
}

// The calendar events Aidha has a copy of, completed ones included. Empty if it
// can't be read - at worst an event shows beside its copy.
export async function fetchCopiedEventKeys(): Promise<Set<string>> {
  try {
    const { data, error } = await supabase
      .from("tasks")
      .select("external_event_id")
      .not("external_event_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) return new Set();
    return new Set((data ?? []).map((row: { external_event_id: string }) => row.external_event_id));
  } catch {
    return new Set();
  }
}
