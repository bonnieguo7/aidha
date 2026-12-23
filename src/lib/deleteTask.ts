import { confirmDelete } from "./confirmDelete";
import { cancelNotification } from "./notifications";
import { supabase } from "./supabase";
import type { TaskRow } from "../types/task";

// Asks first, then deletes the task and its reminders. `deleted` is false with
// no error when the user backs out.
export async function deleteTask(task: TaskRow): Promise<{ deleted: boolean; error: string | null }> {
  if (!(await confirmDelete(`Delete "${task.title}"? This can't be undone.`))) return { deleted: false, error: null };
  await cancelNotification(task.leaving_notification_id);
  await cancelNotification(task.datetime_notification_id);
  const { error } = await supabase.from("tasks").delete().eq("id", task.id);
  return { deleted: !error, error: error?.message ?? null };
}
