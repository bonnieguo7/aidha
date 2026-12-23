import type { HabitProgress } from "./habits";
import type { HabitCadence } from "../types/habit";

interface Status {
  habit: { title: string; cadence: HabitCadence };
  progress: HabitProgress;
  checkedInToday: boolean;
}

export interface TodaySummary {
  done: number;
  total: number;
  headline: string;
  detail: string;
}

const MAX_NAMED = 2;

// How today is going. Daily habits count until their goal is met. A weekly or
// monthly one isn't owed on any given day, so it counts, as done, only on a day
// it's checked in.
export function summarizeToday(statuses: Status[]): TodaySummary {
  const isDone = (s: Status) => (s.habit.cadence === "daily" ? s.progress.met : s.checkedInToday);
  const counted = statuses.filter((s) => s.habit.cadence === "daily" || s.checkedInToday);
  const left = counted.filter((s) => !isDone(s));
  const total = counted.length;
  const done = total - left.length;

  if (total === 0) return { done, total, headline: "Nothing due today", detail: "A good day to get ahead on a habit" };
  if (left.length === 0) return { done, total, headline: "All done for today", detail: `${done} of ${total} habits` };

  const names = left
    .slice(0, MAX_NAMED)
    .map(({ habit, progress }) => (progress.target > 1 ? `${habit.title} (${progress.done}/${progress.target})` : habit.title));
  const more = left.length - names.length;
  return {
    done,
    total,
    headline: `${done} of ${total} done today`,
    detail: `Still to go: ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}`,
  };
}
