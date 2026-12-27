import { createClient } from "https://esm.sh/@supabase/supabase-js@2.111.0";
import { corsHeaders } from "../_shared/cors.ts";
import {
  fetchCalendarEvents,
  GoogleAuthError,
  isShown,
  listCalendars,
  refreshAccessToken,
  calendarDigestItems,
  googleSeriesKey,
  isHiddenEvent,
  type HiddenEvent,
} from "../_shared/googleCalendar.ts";
import {
  composeMorningMessage,
  isDigestDue,
  toLocalWallClock,
  zonedTimeToUtc,
  type DigestHabit,
  type DigestItem,
} from "../_shared/morningDigest.ts";

// Run once a minute by pg_cron. For each user who turned the morning check-in
// on and whose chosen local time has arrived, writes today's message into
// morning_messages (once per day). Nothing is delivered yet - a sender can be
// added here later.
//
// Safe to call by anyone who can reach it: it only writes messages that are
// already due, each at most once, and its response carries counts only - never
// anyone's tasks or message text.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const PAGE = 1000;
// How far back check-ins are read - enough for year-long streaks.
const HISTORY_DAYS = 400;

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface Settings {
  user_id: string;
  send_time: string;
  timezone: string;
}

// Today's events from the user's Google Calendar, if they connected it. Any
// problem here (revoked access, Google down) leaves them out rather than
// stopping the summary.
async function googleEventItems(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  userId: string,
  today: string,
  timeZone: string,
  items: DigestItem[]
): Promise<DigestItem[]> {
  try {
    const { data, error } = await supabase
      .from("google_calendar_connections")
      .select("client_id, refresh_token, status, calendar_overrides")
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();
    if (error || !data) return [];

    const accessToken = await refreshAccessToken(data.client_id, data.refresh_token);
    const calendars = (await listCalendars(accessToken)).filter((c) => isShown(c, data.calendar_overrides ?? {}));
    const nextDay = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    // The user's whole local day.
    const events = await fetchCalendarEvents(
      accessToken,
      calendars,
      zonedTimeToUtc(`${today}T00:00`, timeZone),
      zonedTimeToUtc(`${nextDay}T00:00`, timeZone)
    );
    // Events Aidha has its own copy of are already among the tasks (or done).
    const copies = await supabase
      .from("tasks")
      .select("external_event_id")
      .eq("user_id", userId)
      .not("external_event_id", "is", null);
    const copied = new Set((copies.data ?? []).map((c: { external_event_id: string }) => c.external_event_id));
    // Nor are ones the user removed from Aidha.
    const removed = await supabase
      .from("hidden_events")
      .select("event_key, whole_series, title, starts_at")
      .eq("user_id", userId);
    const hidden: HiddenEvent[] = removed.data ?? [];
    return calendarDigestItems(
      events.filter(
        (e) =>
          !copied.has(e.id) &&
          !isHiddenEvent(
            {
              key: e.id,
              seriesKey: e.recurring ? googleSeriesKey(e.id) : null,
              title: e.title,
              start: e.start,
              allDay: e.allDay,
            },
            hidden
          )
      ),
      today,
      (iso) => toLocalWallClock(iso, timeZone),
      items
    );
  } catch (err) {
    if (err instanceof GoogleAuthError) {
      await supabase
        .from("google_calendar_connections")
        .update({ status: "needs_reconnect", updated_at: new Date().toISOString() })
        .eq("user_id", userId);
    }
    console.error(`morning-digest: Google Calendar skipped for user ${userId}: ${String(err)}`);
    return [];
  }
}

// deno-lint-ignore no-explicit-any
async function writeMessage(supabase: any, settings: Settings, localNow: string): Promise<void> {
  const { user_id, timezone } = settings;
  const local = (iso: string | null) => (iso ? toLocalWallClock(iso, timezone) : null);

  const tasks = await supabase
    .from("tasks")
    .select("type, title, datetime, leaving_by, location_raw_text, priority, requires_downtime")
    .eq("user_id", user_id)
    .eq("is_completed", false)
    .limit(PAGE);
  if (tasks.error) throw new Error(`tasks: ${tasks.error.message}`);

  const habits = await supabase
    .from("habits")
    .select("id, title, cadence, target_count")
    .eq("user_id", user_id)
    .is("archived_at", null)
    .order("created_at", { ascending: true });
  if (habits.error) throw new Error(`habits: ${habits.error.message}`);

  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
  const checkins: { habit_id: string; completed_at: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = await supabase
      .from("habit_checkins")
      .select("habit_id, completed_at")
      .eq("user_id", user_id)
      .gte("completed_at", since)
      .order("completed_at", { ascending: true })
      .range(from, from + PAGE - 1);
    if (page.error) throw new Error(`check-ins: ${page.error.message}`);
    checkins.push(...(page.data ?? []));
    if (!page.data || page.data.length < PAGE) break;
  }

  // deno-lint-ignore no-explicit-any
  const items: DigestItem[] = (tasks.data ?? []).map((t: any) => ({
    type: t.type,
    title: t.title,
    when: local(t.datetime),
    leaveBy: local(t.leaving_by),
    location: t.location_raw_text,
    priority: t.priority,
    flexible: t.requires_downtime,
  }));
  // deno-lint-ignore no-explicit-any
  const digestHabits: DigestHabit[] = (habits.data ?? []).map((h: any) => ({
    title: h.title,
    cadence: h.cadence,
    target: h.target_count,
    checkins: checkins.filter((c) => c.habit_id === h.id).map((c) => local(c.completed_at)!),
  }));

  const today = localNow.slice(0, 10);
  items.push(...(await googleEventItems(supabase, user_id, today, timezone, items)));
  const body = composeMorningMessage({ today, items, habits: digestHabits });
  const { error } = await supabase
    .from("morning_messages")
    .upsert({ user_id, local_date: today, body }, { onConflict: "user_id,local_date", ignoreDuplicates: true });
  if (error) throw new Error(`save: ${error.message}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ error: "Server misconfigured." }, 500);
  }
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const settings = await supabase
    .from("morning_checkin_settings")
    .select("user_id, send_time, timezone")
    .eq("enabled", true);
  if (settings.error) return jsonResponse({ error: `Settings query failed: ${settings.error.message}` }, 500);

  const now = new Date().toISOString();
  let written = 0;
  let failed = 0;
  for (const row of (settings.data ?? []) as Settings[]) {
    // One user's bad data or time zone mustn't stop everyone else's.
    try {
      const localNow = toLocalWallClock(now, row.timezone);
      if (!isDigestDue(row.send_time, localNow, false)) continue;
      const existing = await supabase
        .from("morning_messages")
        .select("id")
        .eq("user_id", row.user_id)
        .eq("local_date", localNow.slice(0, 10))
        .maybeSingle();
      if (existing.error) throw new Error(existing.error.message);
      if (existing.data) continue;
      await writeMessage(supabase, row, localNow);
      written++;
    } catch (err) {
      console.error(`morning-digest failed for user ${row.user_id}: ${String(err)}`);
      failed++;
    }
  }

  return jsonResponse({ written, failed }, 200);
});
