import type { TaskRow } from "../types/task";
import { weekDays } from "./calendarGrid";
import { eventsOnDay, type ExternalEvent } from "./externalEvents";
import { dayKey } from "./habits";
import { DEFAULT_TASK_PRIORITY, effectivePriority } from "./priority";

export type AgendaItem = { kind: "task"; task: TaskRow } | { kind: "external"; event: ExternalEvent };

export interface AgendaDay {
  key: string;
  title: string;
  day: Date;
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

// Whether something belongs on a day. A flexible task's date is only a nudge, so
// it's listed with the undated ones instead.
const hasDay = (t: TaskRow) => Boolean(t.datetime) && !t.requires_downtime;

// What's dated in the weeks on show, done or not, with the open ones as they
// were last loaded: those have fresher leave-by times and new repeats.
export function withLatest(dated: TaskRow[], open: TaskRow[]): TaskRow[] {
  return [...new Map([...dated, ...open].map((t) => [t.id, t])).values()];
}

// Everything on one day, done or not, and nothing from any other.
export function agendaDay(rows: TaskRow[], external: ExternalEvent[], date: Date, now: Date): AgendaDay {
  const day = startOfDay(date);
  const key = dayKey(day);
  const tasks = rows.filter((t) => hasDay(t) && dayKey(new Date(t.datetime!)) === key);
  return { key, title: dayTitle(day, now), day, items: dayItems(tasks, external, day) };
}

// The days of `date`'s week that have something on them.
export function agendaWeek(rows: TaskRow[], external: ExternalEvent[], date: Date, now: Date): AgendaDay[] {
  return weekDays(date)
    .map((day) => agendaDay(rows, external, day, now))
    .filter((d) => d.items.length > 0);
}

export function weekTitle(date: Date, now: Date): { name: string | null; range: string } {
  const [first, , , , , , last] = weekDays(date);
  const thisWeek = weekDays(now)[0];
  const weeksAway = Math.round((first.getTime() - thisWeek.getTime()) / (7 * 86_400_000));
  const name = { [-1]: "Last week", 0: "This week", 1: "Next week" }[weeksAway] ?? null;
  const short = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return { name, range: `${short(first)} - ${short(last)}` };
}

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
const rank = (t: TaskRow) => PRIORITY_RANK[effectivePriority(t) ?? DEFAULT_TASK_PRIORITY];

// Open things that aren't tied to a day, the most important first.
export function anytimeTasks(open: TaskRow[]): TaskRow[] {
  return open.filter((t) => !hasDay(t)).sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}

// The days that get a dot: those with something to show when picked.
export function markedDays(rows: TaskRow[]): Set<string> {
  return new Set(rows.filter(hasDay).map((t) => dayKey(new Date(t.datetime!))));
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
