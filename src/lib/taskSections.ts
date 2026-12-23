import type { TaskRow } from "../types/task";
import { isInProgress } from "./duration";

export type TaskSectionKey = "overdue" | "today" | "upcoming" | "anytime" | "done";

export interface TaskSection {
  key: TaskSectionKey;
  title: string;
  data: TaskRow[];
}

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };

const soonestFirst = (a: TaskRow, b: TaskRow) => a.datetime!.localeCompare(b.datetime!);
const importantFirst = (a: TaskRow, b: TaskRow) =>
  PRIORITY_RANK[a.priority ?? "low"] - PRIORITY_RANK[b.priority ?? "low"] || a.title.localeCompare(b.title);

// Open tasks by when they need doing. A flexible task's date is only a nudge
// (as on Today), so it's always "Anytime" and never overdue.
export function groupOpenTasks(tasks: TaskRow[], now: Date): TaskSection[] {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const groups: Record<"overdue" | "today" | "upcoming" | "anytime", TaskRow[]> = {
    overdue: [],
    today: [],
    upcoming: [],
    anytime: [],
  };
  for (const task of tasks) {
    const due = task.datetime && !task.requires_downtime ? new Date(task.datetime) : null;
    if (!due) groups.anytime.push(task);
    else if (due < now && !isInProgress(task, now)) groups.overdue.push(task);
    else if (due < tomorrow) groups.today.push(task);
    else groups.upcoming.push(task);
  }
  const sections: TaskSection[] = [
    { key: "overdue", title: "Overdue", data: groups.overdue.sort(soonestFirst) },
    { key: "today", title: "Today", data: groups.today.sort(soonestFirst) },
    { key: "upcoming", title: "Upcoming", data: groups.upcoming.sort(soonestFirst) },
    { key: "anytime", title: "Anytime", data: groups.anytime.sort(importantFirst) },
  ];
  return sections.filter((section) => section.data.length > 0);
}

// Archived tasks, the most recently finished first.
export function groupDoneTasks(tasks: TaskRow[]): TaskSection[] {
  if (tasks.length === 0) return [];
  const data = [...tasks].sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));
  return [{ key: "done", title: "Completed", data }];
}
