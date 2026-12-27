import { refreshHabitReminders } from "./habitReminders";
import { parseNotes, serializeNotes } from "./notes";
import { cancelNotification } from "./notifications";
import { supabase } from "./supabase";
import { syncDueNotification } from "./syncDueNotification";
import type { TaskRow } from "../types/task";

// Checklist items with reminders. Each is an ordinary task, named in the item's
// line of the notes; the task is the one that says whether it's done.

// The tasks behind a set of items. Null if they can't be read; one that has
// been deleted is just missing.
export async function fetchLinkedTasks(ids: string[]): Promise<Map<string, TaskRow> | null> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase.from("tasks").select("*").in("id", ids);
  if (error) return null;
  return new Map(((data ?? []) as TaskRow[]).map((task) => [task.id, task]));
}

// Ticks or unticks items to agree with their tasks. The notes come back
// untouched if they already do.
export function matchTasks(notes: string, tasks: Map<string, Pick<TaskRow, "is_completed">>): string {
  const { text, items } = parseNotes(notes);
  let changed = false;
  const next = items.map((item) => {
    const task = item.taskId ? tasks.get(item.taskId) : undefined;
    if (!task || task.is_completed === item.done) return item;
    changed = true;
    return { ...item, done: task.is_completed };
  });
  return changed ? serializeNotes(text, next) : notes;
}

export async function createReminderTask(
  title: string,
  at: Date,
  from: string
): Promise<{ task: TaskRow | null; error: string | null }> {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return { task: null, error: "Sign in again to save this." };
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      user_id: auth.session.user.id,
      raw_input: title,
      type: "task",
      title,
      datetime: at.toISOString(),
      date_certainty: "exact",
      priority: "normal",
      requires_downtime: false,
      notes: `From the checklist for ${from}`,
    })
    .select()
    .single();
  if (error) return { task: null, error: error.message };
  const task = await syncDueNotification(data as TaskRow);
  // A new task changes what the day's check-ins should say.
  refreshHabitReminders();
  return { task, error: null };
}

export async function removeReminderTask(task: TaskRow): Promise<string | null> {
  await cancelNotification(task.leaving_notification_id);
  await cancelNotification(task.datetime_notification_id);
  const { error } = await supabase.from("tasks").delete().eq("id", task.id);
  return error?.message ?? null;
}

export function reminderLabel(task: Pick<TaskRow, "datetime" | "is_completed">): string {
  if (task.is_completed) return "Done";
  if (!task.datetime) return "In your tasks";
  return new Date(task.datetime).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
