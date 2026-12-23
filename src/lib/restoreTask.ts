import { supabase } from "./supabase";
import type { TaskRow } from "../types/task";

// Marks a finished task as not done. Returns an error message, or null.
export async function restoreTask(task: TaskRow): Promise<string | null> {
  const { error } = await supabase.from("tasks").update({ is_completed: false, completed_at: null }).eq("id", task.id);
  return error?.message ?? null;
}
