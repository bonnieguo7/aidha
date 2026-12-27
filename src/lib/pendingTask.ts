import { formatDuration } from "./duration";
import { createTaskOn } from "./manualTask";
import { notesPreview } from "./notes";
import { effectivePriority, PRIORITY_LABELS } from "./priority";
import { describeRecurrence } from "./recurrenceLabel";
import type { ParsedTask } from "../types/task";

// Edits to a task that hasn't been saved yet, and how the form sums it up. Its
// datetime is a local "YYYY-MM-DDTHH:mm:ss" with no timezone, so the date and
// time are read from the text rather than risking a round trip through UTC.

const DEFAULT_TIME = "09:00";

export function dateParts(task: Pick<ParsedTask, "datetime">): { date: string; time: string } {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(task.datetime ?? "");
  return match ? { date: match[1], time: match[2] } : { date: "", time: "" };
}

// The task's moment as a local Date, or null without one.
export function taskDate(task: Pick<ParsedTask, "datetime">): Date | null {
  const { date, time } = dateParts(task);
  if (!date) return null;
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm);
}

// Moves the task to a "YYYY-MM-DD" day at the time it had. A first date gets
// the same time of day the manual form starts on.
export function withDate(task: ParsedTask, date: string, now: Date): ParsedTask {
  const [y, m, d] = date.split("-").map(Number);
  const time = dateParts(task).time || dateParts(createTaskOn(new Date(y, m - 1, d), now)).time || DEFAULT_TIME;
  return { ...task, datetime: `${date}T${time}:00`, date_certainty: "exact" };
}

export function withTime(task: ParsedTask, time: string): ParsedTask {
  const { date } = dateParts(task);
  return date ? { ...task, datetime: `${date}T${time}:00` } : task;
}

// Back to "whenever". How long it takes means nothing without a start.
export function withoutDate(task: ParsedTask): ParsedTask {
  return { ...task, datetime: null, date_certainty: "none", requires_downtime: true, duration_minutes: null };
}

export function formatDay(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export interface GroupSummary {
  title: string;
  detail: string;
}

export function whenSummary(task: ParsedTask): GroupSummary {
  const date = taskDate(task);
  const repeats = describeRecurrence(task.recurring?.frequency ?? null, task.recurring?.interval_detail ?? null, date);
  if (!date) return { title: task.date_certainty === "approximate" ? "Soon, no fixed time" : "Add a date", detail: repeats };
  const length = task.duration_minutes ? formatDuration(task.duration_minutes) : "No length";
  return { title: `${formatDay(date)} · ${formatTime(date)}`, detail: `${length} · ${repeats}` };
}

// Whatever isn't when or where. An event has no priority, so only its notes.
export function moreSummary(task: ParsedTask): GroupSummary {
  const priority = effectivePriority(task);
  const notes = notesPreview(task.notes);
  return priority
    ? { title: `${PRIORITY_LABELS[priority]} priority`, detail: notes ?? "No notes" }
    : { title: "Notes", detail: notes ?? "None yet" };
}
