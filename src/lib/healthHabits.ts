import { checkinTimeFor, dayKey } from "./habits";
import type { HabitCheckin, HabitRow, HealthMetric } from "../types/habit";

// Habits that Apple Health can check off: what each one measures, and which days
// should be checked. Nothing here touches the health store itself (lib/health).

// Linking a habit checks off the goals already reached this far back, which is
// as far as the habit's calendar goes.
export const HEALTH_HISTORY_DAYS = 365;
// After that, how far back a day can still be checked off, for goals reached
// after the app was last open.
export const HEALTH_LOOKBACK_DAYS = 7;

interface MetricInfo {
  label: string;
  // Null where any amount counts (a strength workout happened or it didn't).
  goal: { default: number; min: number; max: number; unit: string } | null;
}

export const HEALTH_METRICS: Record<HealthMetric, MetricInfo> = {
  steps: { label: "Steps", goal: { default: 10000, min: 100, max: 100000, unit: "steps" } },
  exercise_minutes: { label: "Exercise", goal: { default: 30, min: 1, max: 600, unit: "minutes" } },
  strength_workout: { label: "Strength", goal: null },
  sleep_hours: { label: "Sleep", goal: { default: 8, min: 1, max: 16, unit: "hours" } },
};

export function parseGoal(metric: HealthMetric, text: string): number | null {
  const range = HEALTH_METRICS[metric].goal;
  const value = Number(text.replace(/,/g, "").trim());
  if (!range || !text.trim() || !Number.isFinite(value)) return null;
  return value >= range.min && value <= range.max ? value : null;
}

export function goalFor(metric: HealthMetric, goal: number | null | undefined): number {
  return goal ?? HEALTH_METRICS[metric].goal?.default ?? 1;
}

// "10,000 steps", "8 hours", "A strength workout".
export function goalLabel(metric: HealthMetric, goal: number | null | undefined): string {
  const range = HEALTH_METRICS[metric].goal;
  return range ? `${goalFor(metric, goal).toLocaleString("en-US")} ${range.unit}` : "A strength workout";
}

// What Health has for a day, against the goal.
export function readingLabel(
  metric: HealthMetric,
  value: number,
  goal: number | null | undefined,
  isToday = true
): string {
  const when = isToday ? "today" : "that day";
  if (metric === "strength_workout") {
    if (value >= 1) return `Strength workout logged ${when}`;
    return isToday ? "No strength workout yet today" : "No strength workout that day";
  }
  const shown = metric === "sleep_hours" ? Math.floor(value * 10) / 10 : Math.floor(value);
  return `${shown.toLocaleString("en-US")} of ${goalLabel(metric, goal)} ${when}`;
}

export interface TimeSpan {
  start: Date;
  end: Date;
}

// The night that ends on `day`: from 6 PM the evening before to 6 PM.
export function sleepWindow(day: Date): TimeSpan {
  const y = day.getFullYear();
  const m = day.getMonth();
  const d = day.getDate();
  return { start: new Date(y, m, d - 1, 18), end: new Date(y, m, d, 18) };
}

// Hours covered within the window. A watch and a phone can both record the same
// night, so overlapping stretches count once.
export function coveredHours(spans: TimeSpan[], window: TimeSpan): number {
  const clipped = spans
    .map((s) => [
      Math.max(s.start.getTime(), window.start.getTime()),
      Math.min(s.end.getTime(), window.end.getTime()),
    ])
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);

  let total = 0;
  let coveredTo = 0;
  for (const [from, to] of clipped) {
    if (to <= coveredTo) continue;
    total += to - Math.max(from, coveredTo);
    coveredTo = to;
  }
  return total / 3_600_000;
}

export function daysAgo(now: Date, days: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
}

function historyStart(now: Date): Date {
  return daysAgo(now, HEALTH_HISTORY_DAYS - 1);
}

// Whether this habit's history has still to be checked off. health_since is the
// earliest day that has been, and is empty until then.
export function needsHistory(habit: HabitRow, now: Date): boolean {
  return !habit.health_since || habit.health_since > dayKey(historyStart(now));
}

// The days Health could check this habit off for, oldest first: its history the
// first time, then the last week. A settled day is left alone, so unchecking one
// stays unchecked.
export function healthDaysToCheck(habit: HabitRow, now: Date): Date[] {
  if (!habit.health_metric) return [];
  const count = needsHistory(habit, now) ? HEALTH_HISTORY_DAYS : HEALTH_LOOKBACK_DAYS;
  const settled = new Set(habit.health_checked_days ?? []);
  const days: Date[] = [];
  for (let back = count - 1; back >= 0; back--) {
    const day = daysAgo(now, back);
    if (!settled.has(dayKey(day))) days.push(day);
  }
  return days;
}

// Enough to cover the lookback with room to spare.
const SETTLED_KEPT = 30;

export interface HealthSyncStore {
  // Each day's total from `from` to `to`, keyed by dayKey; a day with nothing
  // recorded may be left out. Null if Health couldn't be read.
  read: (metric: HealthMetric, from: Date, to: Date) => Promise<Map<string, number> | null>;
  addCheckins: (habitId: string, times: Date[]) => Promise<boolean>;
  saveProgress: (habitId: string, progress: { health_checked_days: string[]; health_since?: string }) => Promise<void>;
}

// Checks off every day whose goal Health shows as reached. Returns whether
// anything was checked off.
export async function applyHealthData(
  habits: HabitRow[],
  checkins: HabitCheckin[],
  now: Date,
  store: HealthSyncStore
): Promise<boolean> {
  let added = false;
  for (const habit of habits) {
    const metric = habit.health_metric;
    const days = healthDaysToCheck(habit, now);
    if (!metric || days.length === 0) continue;
    const values = await store.read(metric, days[0], days[days.length - 1]);
    if (!values) continue;

    const goal = goalFor(metric, habit.health_goal);
    const met = days.filter((day) => (values.get(dayKey(day)) ?? 0) >= goal);
    const done = new Set(checkins.filter((c) => c.habit_id === habit.id).map((c) => dayKey(new Date(c.completed_at))));
    // A day already checked off by hand needs nothing added, but is settled.
    const times = met.filter((day) => !done.has(dayKey(day))).map((day) => checkinTimeFor(day, now));
    if (times.length > 0) {
      if (!(await store.addCheckins(habit.id, times))) continue;
      added = true;
    }

    // Nothing at all usually means access hasn't been given yet, so the history
    // is asked for again next time.
    const imported = needsHistory(habit, now) && [...values.values()].some((v) => v > 0);
    if (met.length === 0 && !imported) continue;
    const settled = [...new Set([...(habit.health_checked_days ?? []), ...met.map(dayKey)])].sort();
    await store.saveProgress(habit.id, {
      health_checked_days: settled.slice(-SETTLED_KEPT),
      ...(imported ? { health_since: dayKey(historyStart(now)) } : {}),
    });
  }
  return added;
}
