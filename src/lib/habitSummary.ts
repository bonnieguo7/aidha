import { periodPhrase, type HabitProgress } from "./habits";
import type { HabitCadence } from "../types/habit";

interface Status {
  habit: { title: string; cadence: HabitCadence };
  progress: HabitProgress;
}

export interface PeriodSummary {
  cadence: HabitCadence;
  done: number;
  total: number;
  headline: string;
  detail: string;
}

const CADENCES: HabitCadence[] = ["daily", "weekly", "monthly"];
const MAX_NAMED = 2;

// How the day, the week and the month are going, each counted against only its
// own habits: a weekly one isn't owed today, so it doesn't belong in today's
// count. A period with no habits is left out.
export function summarizeHabits(statuses: Status[]): PeriodSummary[] {
  return CADENCES.flatMap((cadence) => {
    const habits = statuses.filter((s) => s.habit.cadence === cadence);
    if (habits.length === 0) return [];
    const left = habits.filter((s) => !s.progress.met);
    const total = habits.length;
    const done = total - left.length;
    const period = periodPhrase(cadence);
    if (left.length === 0) {
      return { cadence, done, total, headline: `All done ${period}`, detail: `${done} of ${total} ${total === 1 ? "habit" : "habits"}` };
    }

    const names = left
      .slice(0, MAX_NAMED)
      .map(({ habit, progress }) => (progress.target > 1 ? `${habit.title} (${progress.done}/${progress.target})` : habit.title));
    const more = left.length - names.length;
    return {
      cadence,
      done,
      total,
      headline: `${done} of ${total} done ${period}`,
      detail: `Still to go: ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}`,
    };
  });
}
