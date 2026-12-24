import { calendarDigestItems } from "../../supabase/functions/_shared/googleCalendar";
import {
  composeMorningMessage,
  isDigestDue,
  type DigestHabit,
  type DigestItem,
} from "../../supabase/functions/_shared/morningDigest";
import { fetchCopiedEventKeys } from "./calendarCopy";
import { formatReminderTime } from "./habits";
import type { CheckInLevel } from "./checkIns";
import { fetchGoogleCalendarEvents } from "./googleCalendar";
import { fetchHabitCheckins, fetchHabits } from "./habitsApi";
import { isoToLocalNaive, localIsoNow } from "./localDatetime";
import { supabase } from "./supabase";
import type { TaskRow } from "../types/task";
import type { HabitCheckin, HabitRow } from "../types/habit";

export const DEFAULT_SEND_TIME = "08:00";

export interface CheckinSettings {
  // How often Aidha checks in through the day.
  check_ins: CheckInLevel;
  // The morning debrief.
  enabled: boolean;
  send_time: string;
  timezone: string;
}

export interface MorningMessage {
  local_date: string;
  body: string;
  created_at: string;
}

export function deviceTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// The user's settings, or the defaults (off, 8:00) if they've never set any.
export async function fetchCheckinSettings(): Promise<CheckinSettings | null> {
  const { data, error } = await supabase
    .from("morning_checkin_settings")
    .select("enabled, send_time, timezone, check_ins")
    .maybeSingle();
  if (error) return null;
  return (
    (data as CheckinSettings | null) ?? {
      enabled: false,
      send_time: DEFAULT_SEND_TIME,
      timezone: deviceTimezone(),
      check_ins: "off",
    }
  );
}

// Saves with the phone's current time zone, so the message follows the user
// when they travel. Returns an error message or null.
export async function saveCheckinSettings(
  userId: string,
  settings: Pick<CheckinSettings, "enabled" | "send_time" | "check_ins">
): Promise<string | null> {
  const { error } = await supabase.from("morning_checkin_settings").upsert(
    {
      user_id: userId,
      enabled: settings.enabled,
      send_time: settings.send_time,
      check_ins: settings.check_ins,
      timezone: deviceTimezone(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  return error?.message ?? null;
}

export async function fetchLatestMorningMessage(): Promise<MorningMessage | null> {
  const { data, error } = await supabase
    .from("morning_messages")
    .select("local_date, body, created_at")
    .order("local_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  return error ? null : (data as MorningMessage | null);
}

const local = (iso: string | null) => isoToLocalNaive(iso)?.slice(0, 16) ?? null;

export function toDigestItems(tasks: TaskRow[]): DigestItem[] {
  return tasks.map((t) => ({
    type: t.type,
    title: t.title,
    when: local(t.datetime),
    leaveBy: local(t.leaving_by),
    location: t.location_raw_text,
    priority: t.type === "event" ? null : t.priority,
    flexible: t.requires_downtime,
  }));
}

export function toDigestHabits(habits: HabitRow[], checkins: HabitCheckin[]): DigestHabit[] {
  return habits.map((h) => ({
    title: h.title,
    cadence: h.cadence,
    target: h.target_count,
    checkins: checkins.filter((c) => c.habit_id === h.id).map((c) => local(c.completed_at)!),
  }));
}

export function greetingFor(now: Date): string {
  if (now.getHours() < 12) return "Good morning! ☀️";
  return now.getHours() < 17 ? "Good afternoon!" : "Good evening!";
}

// What the morning message would say if it were written right now, built on the
// phone with the same code the server uses. Null if anything fails to load.
export async function previewMorningMessage(greeting?: string, includeHabits = false): Promise<string | null> {
  const now = new Date();
  const since = new Date(now.getFullYear() - 1, now.getMonth(), 1);
  const [tasks, habits, checkins] = await Promise.all([
    supabase.from("tasks").select("*").eq("is_completed", false),
    fetchHabits(),
    fetchHabitCheckins(since),
  ]);
  if (tasks.error || !habits.data || !checkins) return null;
  const today = localIsoNow().slice(0, 10);
  const items = toDigestItems((tasks.data ?? []) as TaskRow[]);
  // Google Calendar events, as the server adds them to the real message.
  const google = await fetchGoogleCalendarEvents(
    new Date(now.getFullYear(), now.getMonth(), now.getDate()),
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  ).catch(() => []);
  const copied = await fetchCopiedEventKeys();
  const uncopied = google.filter((e) => !copied.has(e.id));
  return composeMorningMessage({
    today,
    greeting,
    includeHabits,
    items: [...items, ...calendarDigestItems(uncopied, today, (iso) => local(iso) ?? "", items)],
    habits: toDigestHabits(habits.data, checkins),
  });
}

// Where today's summary stands, in a few words, for the card. `localNow` is the
// phone's "YYYY-MM-DDTHH:mm"; `writtenAt` is today's written time, if any.
export function checkinStatus(
  sendTime: string,
  localNow: string,
  writtenAt: string | null
): { text: string; waiting: boolean } {
  const time = formatReminderTime(sendTime) ?? sendTime;
  if (writtenAt) return { text: `Written at ${writtenAt}. Next: tomorrow at ${time}.`, waiting: false };
  if (localNow.slice(11, 16) < sendTime) return { text: `Next: today at ${time}.`, waiting: true };
  if (isDigestDue(sendTime, localNow, false)) return { text: "Writing today's summary…", waiting: true };
  return { text: `Next: tomorrow at ${time}.`, waiting: false };
}
