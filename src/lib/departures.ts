import { cancelNotification } from "./notifications";
import { refreshLeavingNotification } from "./scheduleDeparture";
import { departureVerdict, type Stamp } from "./stamps";
import { supabase } from "./supabase";
import type { DepartureRow } from "../types/departure";
import type { TaskRow } from "../types/task";

const UNIQUE_VIOLATION = "23505";

// The departure already recorded for this task at its current time, if any.
export function departureFor(task: TaskRow, departures: DepartureRow[]): DepartureRow | null {
  if (!task.datetime) return null;
  const startsAt = new Date(task.datetime).getTime();
  return departures.find((d) => d.task_id === task.id && new Date(d.event_at).getTime() === startsAt) ?? null;
}

// Departures recorded for these tasks. Null if they can't be read.
export async function fetchDeparturesFor(tasks: TaskRow[]): Promise<DepartureRow[] | null> {
  const ids = tasks.filter((t) => t.leaving_by).map((t) => t.id);
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("departures").select("*").in("task_id", ids);
  return error ? null : ((data ?? []) as DepartureRow[]);
}

// Departures in [start, end). Null if they can't be read.
export async function fetchDepartures(start: Date, end: Date): Promise<DepartureRow[] | null> {
  const { data, error } = await supabase
    .from("departures")
    .select("*")
    .gte("left_at", start.toISOString())
    .lt("left_at", end.toISOString())
    .order("left_at", { ascending: true });
  return error ? null : ((data ?? []) as DepartureRow[]);
}

export async function fetchRecentDepartures(count: number): Promise<DepartureRow[] | null> {
  const { data, error } = await supabase
    .from("departures")
    .select("*")
    .order("left_at", { ascending: false })
    .limit(count);
  return error ? null : ((data ?? []) as DepartureRow[]);
}

export function departureStamp(departure: DepartureRow): Stamp {
  return {
    id: departure.id,
    kind: "left",
    title: departure.title,
    at: departure.left_at,
    verdict: departureVerdict(new Date(departure.leaving_by), new Date(departure.left_at)),
  };
}

export interface RecordDepartureResult {
  // Null with no error means it had already been recorded.
  departure: DepartureRow | null;
  error: string | null;
}

// Saves that the user has left, then calls off the "time to leave" reminder.
export async function recordDeparture(task: TaskRow, leftAt: Date): Promise<RecordDepartureResult> {
  const { data, error } = await supabase
    .from("departures")
    .insert({
      task_id: task.id,
      title: task.title,
      event_at: task.datetime,
      leaving_by: task.leaving_by,
      left_at: leftAt.toISOString(),
    })
    .select()
    .single();
  if (error?.code === UNIQUE_VIOLATION) return { departure: null, error: null };
  if (error || !data) return { departure: null, error: error?.message ?? "Please try again." };

  await cancelNotification(task.leaving_notification_id);
  // Marking the Live Activity as started keeps the server from starting one for
  // someone who left early. Best-effort: the departure itself is saved.
  const { error: taskError } = await supabase
    .from("tasks")
    .update({
      leaving_notification_id: null,
      live_activity_started_at: task.live_activity_started_at ?? leftAt.toISOString(),
    })
    .eq("id", task.id);
  if (taskError) console.error("recordDeparture: reminder not cleared", taskError);
  return { departure: data as DepartureRow, error: null };
}

// Takes back a mis-tap. `task` is the task as it was before recordDeparture.
// Returns an error message, or null.
export async function undoDeparture(departure: DepartureRow, task: TaskRow): Promise<string | null> {
  const { error } = await supabase.from("departures").delete().eq("id", departure.id);
  if (error) return error.message;
  try {
    await supabase
      .from("tasks")
      .update({ live_activity_started_at: task.live_activity_started_at })
      .eq("id", task.id);
    // The old reminder is canceled, so its id must not look current.
    await refreshLeavingNotification({ ...task, leaving_notification_id: null });
  } catch (err) {
    console.error("undoDeparture: reminder not restored", err);
  }
  return null;
}
