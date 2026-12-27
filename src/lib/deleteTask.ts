import { confirmDelete } from "./confirmDelete";
import { askToRemove, hideEvent } from "./hiddenEvents";
import { cancelNotification } from "./notifications";
import { supabase } from "./supabase";
import type { TaskRow } from "../types/task";

// Asks first, then deletes the task and its reminders. `deleted` is false with
// no error when the user backs out.
export async function deleteTask(task: TaskRow): Promise<{ deleted: boolean; error: string | null }> {
  const eventKey = task.external_event_id;
  const confirmed = eventKey
    ? (await askToRemove(task.title, false)) !== null
    : await confirmDelete(`Delete "${task.title}"? This can't be undone.`);
  if (!confirmed) return { deleted: false, error: null };
  // A copy of a calendar event: without this the original would show again.
  if (eventKey) {
    const error = await hideEvent({
      event_key: eventKey,
      whole_series: false,
      title: task.title,
      starts_at: task.datetime ?? task.created_at,
    });
    if (error) return { deleted: false, error };
  }
  await cancelNotification(task.leaving_notification_id);
  await cancelNotification(task.datetime_notification_id);
  const { error } = await supabase.from("tasks").delete().eq("id", task.id);
  return { deleted: !error, error: error?.message ?? null };
}
