import { getCurrentUserLocation } from "./locationPermission";
import { updateDepartureForTask } from "./scheduleDeparture";
import { supabase } from "./supabase";
import { syncDueNotification } from "./syncDueNotification";
import type { TaskRow } from "../types/task";

export type SnoozeOption = "1h" | "tomorrow" | "next_week";

// When a snoozed task will be due. Counted from its due time, or from today if
// that has already passed - so snoozing always lands in the future. "Tomorrow"
// and "next week" keep the task's time of day; a task with no time gets 9am.
export function computeSnoozedDatetime(task: TaskRow, option: SnoozeOption, now: Date = new Date()): Date {
  const due = task.datetime ? new Date(task.datetime) : null;
  const isPast = !due || due <= now;

  if (option === "1h") {
    return new Date((isPast ? now : due).getTime() + 60 * 60 * 1000);
  }

  const day = isPast ? now : due;
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() + (option === "tomorrow" ? 1 : 7),
    due ? due.getHours() : 9,
    due ? due.getMinutes() : 0
  );
}

// "Today at 9:20 PM", "Wed, Dec 23 at 5:00 PM".
export function formatUntil(until: Date, now: Date = new Date()): string {
  const time = until.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const day = until.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return `${until.toDateString() === now.toDateString() ? "Today" : day} at ${time}`;
}

export interface SnoozeChoice {
  option: SnoozeOption;
  until: Date;
  label: string;
}

// The one-tap choices for a task, each saying exactly when it would then be due.
// A repeating task takes its time of day from its due time, so "1 hour" would
// shift every future repeat too - it's left out.
export function snoozeChoices(task: TaskRow, now: Date = new Date()): SnoozeChoice[] {
  const options: SnoozeOption[] = task.recurring_frequency ? ["tomorrow", "next_week"] : ["1h", "tomorrow", "next_week"];
  return options.map((option) => {
    const until = computeSnoozedDatetime(task, option, now);
    return { option, until, label: formatUntil(until, now) };
  });
}

// Moves a task to a new time and recomputes its "leaving by" reminder if it has
// a location - same background nicety EditTaskScreen applies after a manual
// date/time change.
export async function snoozeTask(task: TaskRow, until: Date): Promise<{ task: TaskRow; error: string | null }> {
  const { data, error } = await supabase
    .from("tasks")
    .update({ datetime: until.toISOString(), date_certainty: "exact" })
    .eq("id", task.id)
    .select()
    .single();

  if (error || !data) return { task, error: error?.message ?? "Please try again." };
  let updated = data as TaskRow;

  updated = await syncDueNotification(updated);

  if (updated.location_raw_text) {
    const userLocation = await getCurrentUserLocation();
    if (userLocation) {
      updated = await updateDepartureForTask(updated, userLocation);
    }
  }

  return { task: updated, error: null };
}
