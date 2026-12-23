import type { TaskRow } from "../types/task";
import { isInProgress } from "./duration";
import { DEFAULT_TASK_PRIORITY, effectivePriority } from "./priority";

export type TaskSectionKey = "overdue" | "today" | "upcoming" | "anytime";

export interface TaskSection {
  key: TaskSectionKey;
  title: string;
  data: TaskRow[];
}

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };

const soonestFirst = (a: TaskRow, b: TaskRow) => a.datetime!.localeCompare(b.datetime!);
const rank = (t: TaskRow) => PRIORITY_RANK[effectivePriority(t) ?? DEFAULT_TASK_PRIORITY];
const importantFirst = (a: TaskRow, b: TaskRow) => rank(a) - rank(b) || a.title.localeCompare(b.title);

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
