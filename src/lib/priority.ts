import type { Priority, TaskType } from "../types/task";

// What a task with no stored priority counts as. Tasks always get one now, but
// older rows (saved before Aidha asked) and any edit that clears it leave it
// null - and an unset priority means "not important enough to mention", so
// it's treated as low rather than as a separate unknown state.
export const DEFAULT_TASK_PRIORITY: Priority = "low";

// The priority to display, group by and save. Only tasks have one: an event's
// fixed time already says how urgent it is, so any left on one is ignored.
export function effectivePriority(item: { type: TaskType; priority: Priority | null }): Priority | null {
  if (item.type === "event") return null;
  return item.priority ?? DEFAULT_TASK_PRIORITY;
}

// What each priority is called, everywhere it's shown.
export const PRIORITY_LABELS: Record<Priority, string> = { high: "High", normal: "Medium", low: "Low" };
