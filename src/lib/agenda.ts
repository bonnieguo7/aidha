import type { TaskRow } from "../types/task";
import { eventsOnDay, type ExternalEvent } from "./externalEvents";
import { dayKey } from "./habits";
import { groupOpenTasks } from "./taskSections";

export type AgendaItem = { kind: "task"; task: TaskRow } | { kind: "external"; event: ExternalEvent };

export interface AgendaSection {
  key: string;
  // "past" is a day before today, listed only while it's picked in the calendar.
  kind: "past" | "overdue" | "day" | "anytime";
  title: string;
  // Set for "past" and "day".
  day: Date | null;
  items: AgendaItem[];
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

export function dayTitle(day: Date, now: Date): string {
  if (dayKey(day) === dayKey(now)) return "Today";
  if (dayKey(day) === dayKey(addDays(now, 1))) return "Tomorrow";
  if (dayKey(day) === dayKey(addDays(now, -1))) return "Yesterday";
  return day.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(day.getFullYear() !== now.getFullYear() && { year: "numeric" }),
  });
}

// One day's items in time order. All-day calendar events, and ones that began
// on an earlier day, come first.
function dayItems(tasks: TaskRow[], external: ExternalEvent[], day: Date): AgendaItem[] {
  const from = day.getTime();
  const startOf = (item: AgendaItem) =>
    item.kind === "task"
      ? new Date(item.task.datetime!).getTime()
      : item.event.allDay
        ? from - 1
        : Math.max(new Date(item.event.start).getTime(), from);
  const items: AgendaItem[] = [
    ...eventsOnDay(external, day).map((event) => ({ kind: "external" as const, event })),
    ...tasks.map((task) => ({ kind: "task" as const, task })),
  ];
  return items.sort((a, b) => startOf(a) - startOf(b));
}

// Everything open, as one list: what's overdue, today, what can be done any
// time, then each coming day that has something. The day picked in the calendar
// is always listed, even when it's empty, so there's somewhere to jump to.
export function buildAgenda({
  open,
  dated,
  external,
  pickedDay,
  externalUntil,
  now,
}: {
  // Tasks and events that aren't done.
  open: TaskRow[];
  // Everything dated in the calendar's visible weeks, done or not. Only used
  // for a picked day that has passed.
  dated: TaskRow[];
  external: ExternalEvent[];
  pickedDay: Date;
  // How far ahead calendar events are listed; past it, only the picked day's are.
  externalUntil: Date;
  now: Date;
}): AgendaSection[] {
  const today = startOfDay(now);
  const picked = startOfDay(pickedDay);
  const groups = Object.fromEntries(groupOpenTasks(open, now).map((s) => [s.key, s.data])) as Record<string, TaskRow[]>;
  const sections: AgendaSection[] = [];

  if (picked < today) {
    const key = dayKey(picked);
    const rows = dated.filter((t) => t.datetime && !t.requires_downtime && dayKey(new Date(t.datetime)) === key);
    sections.push({ key, kind: "past", title: dayTitle(picked, now), day: picked, items: dayItems(rows, external, picked) });
  }

  if (groups.overdue) {
    sections.push({
      key: "overdue",
      kind: "overdue",
      title: "Overdue",
      day: null,
      items: groups.overdue.map((task) => ({ kind: "task", task })),
    });
  }

  const stillAhead = external.filter((e) => new Date(e.end) > now);
  sections.push({
    key: dayKey(today),
    kind: "day",
    title: "Today",
    day: today,
    items: dayItems(groups.today ?? [], stillAhead, today),
  });

  if (groups.anytime) {
    sections.push({
      key: "anytime",
      kind: "anytime",
      title: "Anytime",
      day: null,
      items: groups.anytime.map((task) => ({ kind: "task", task })),
    });
  }

  const upcoming = new Map<string, { day: Date; tasks: TaskRow[] }>();
  const addDay = (day: Date) => {
    const key = dayKey(day);
    if (!upcoming.has(key)) upcoming.set(key, { day, tasks: [] });
    return upcoming.get(key)!;
  };
  for (const task of groups.upcoming ?? []) addDay(startOfDay(new Date(task.datetime!))).tasks.push(task);
  for (let day = addDays(today, 1); day < externalUntil; day = addDays(day, 1)) {
    if (eventsOnDay(external, day).length > 0) addDay(day);
  }
  if (picked > today) addDay(picked);

  for (const { day, tasks } of [...upcoming.values()].sort((a, b) => a.day.getTime() - b.day.getTime())) {
    const listed = day < externalUntil || day.getTime() === picked.getTime() ? external : [];
    sections.push({
      key: dayKey(day),
      kind: "day",
      title: dayTitle(day, now),
      day,
      items: dayItems(tasks, listed, day),
    });
  }
  return sections;
}

// The days that get a dot: exactly those with something to show when picked.
export function markedDays(open: TaskRow[], dated: TaskRow[], now: Date): Set<string> {
  const today = dayKey(now);
  const days = new Set<string>();
  const add = (rows: TaskRow[], past: boolean) => {
    for (const t of rows) {
      if (!t.datetime || t.requires_downtime) continue;
      const key = dayKey(new Date(t.datetime));
      if (key < today === past) days.add(key);
    }
  };
  add(dated, true);
  add(open, false);
  return days;
}

export interface ArchiveSection {
  key: string;
  title: string;
  data: TaskRow[];
}

// An event archives itself, so it has no completed_at; its own time stands in.
export const finishedAt = (t: TaskRow): string => t.completed_at ?? t.datetime ?? t.created_at;

// Finished tasks and past events by month, the latest first.
export function groupArchive(rows: TaskRow[]): ArchiveSection[] {
  const sections: ArchiveSection[] = [];
  const time = (t: TaskRow) => new Date(finishedAt(t)).getTime();
  for (const row of [...rows].sort((a, b) => time(b) - time(a))) {
    const title = new Date(finishedAt(row)).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(row);
    else sections.push({ key: title, title, data: [row] });
  }
  return sections;
}
