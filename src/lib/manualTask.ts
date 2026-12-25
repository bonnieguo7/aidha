import type { ParsedTask } from "../types/task";

// A blank task for the manual form: an undated task with just the defaults the
// AI would otherwise fill in. Priority stays null - a task with none counts as
// low (see effectivePriority).
export function createBlankTask(): ParsedTask {
  return {
    type: "task",
    title: "",
    datetime: null,
    date_certainty: "none",
    location: null,
    recurring: null,
    priority: null,
    requires_downtime: true,
    needs_clarification: [],
    confirmation_note: null,
    duration_minutes: null,
    notes: null,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

// A blank task on a chosen day: at 9 in the morning, or the next full hour if
// it's today. A day gone by is left out, since nothing new is due then.
export function createTaskOn(day: Date, now: Date): ParsedTask {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (midnight(day) < midnight(now)) return createBlankTask();
  const hour = midnight(day) > midnight(now) ? 9 : Math.min(now.getHours() + 1, 23);
  const date = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
  return { ...createBlankTask(), datetime: `${date}T${pad(hour)}:00:00`, date_certainty: "exact" };
}

export function canSaveManualTask(task: ParsedTask): boolean {
  return task.title.trim().length > 0;
}

// Settles the fields the AI normally derives, so a hand-built task is saved the
// same way an AI-built one is: an exact date exists or it doesn't, and "whenever"
// (requires_downtime) follows mechanically from that, as it does in parse-task.
// A duration means nothing without a start time, so it's dropped without one.
export function finalizeManualTask(task: ParsedTask): ParsedTask {
  const hasDate = Boolean(task.datetime);
  return {
    ...task,
    title: task.title.trim(),
    date_certainty: hasDate ? "exact" : "none",
    requires_downtime: !hasDate,
    duration_minutes: hasDate ? task.duration_minutes : null,
    notes: task.notes?.trim() || null,
    needs_clarification: [],
    confirmation_note: null,
  };
}
