// What the user got done this week, for the top of the Profile. No imports
// beyond types and the week boundary.
import { startOfWeek } from "./accomplishments";
import type { CompletedItem } from "./fetchAccomplishments";

export interface Win {
  key: string;
  title: string;
  // For a habit, the number of days it was done this week; null for a task.
  days: number | null;
}

export interface WeekRecap {
  count: number;
  lastWeek: number;
  // Only ever good news: said when this week is ahead, otherwise null.
  comparison: string | null;
  // Monday to Sunday.
  days: ("done" | "open" | "ahead")[];
  // Habits kept most often first, then tasks, newest first.
  wins: Win[];
}

const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, date.getHours(), date.getMinutes(), date.getSeconds());

// `items` are this week's; `times` are completion times reaching back at least a week before it.
export function weekRecap(items: CompletedItem[], times: string[], now: Date): WeekRecap {
  const monday = startOfWeek(now);
  const at = times.map((t) => new Date(t).getTime());
  const countIn = (from: Date, to: Date) => at.filter((t) => t >= from.getTime() && t < to.getTime()).length;

  const count = items.length;
  const lastWeek = countIn(addDays(monday, -7), monday);
  const lastSoFar = countIn(addDays(monday, -7), addDays(now, -7));
  const comparison =
    lastWeek === 0
      ? null
      : count > lastWeek
        ? `${count - lastWeek} more than all of last week`
        : count > lastSoFar
          ? `${count - lastSoFar} ahead of this time last week`
          : null;

  const doneDays = new Set(items.map((i) => new Date(i.completed_at).toDateString()));
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    if (doneDays.has(day.toDateString())) return "done" as const;
    return day > now ? ("ahead" as const) : ("open" as const);
  });

  const habits = new Map<string, { title: string; days: Set<string> }>();
  const tasks: Win[] = [];
  for (const item of items) {
    if (item.kind === "task") {
      tasks.push({ key: item.id, title: item.title, days: null });
      continue;
    }
    const habit = habits.get(item.habit.id) ?? { title: item.title, days: new Set<string>() };
    habit.days.add(new Date(item.completed_at).toDateString());
    habits.set(item.habit.id, habit);
  }
  const kept = [...habits]
    .map(([key, h]) => ({ key, title: h.title, days: h.days.size }))
    .sort((a, b) => b.days - a.days);

  return { count, lastWeek, comparison, days, wins: [...kept, ...tasks] };
}
