import type { HabitDraft, HabitRow } from "../types/habit";
import { MAX_TARGET } from "./habits";
import { goalFor, HEALTH_METRICS } from "./healthHabits";

// Habits with a number in them. Some are done one at a time ("8 glasses"), so
// each check-in is one; others are an amount measured over the day ("10,000
// steps"), which is shown but isn't what check-ins count.

export interface HabitAmount {
  done: number;
  target: number;
  unit: string;
}

// "3 times a week" is how often, not how many in a day.
const COUNTED = /\b(\d{1,2})\s+(?:glass(?:es)?|cups?|bottles?|servings?|portions?|meals?|times)\b(?!\s+(?:a|per|each|every)\s+(?:week|month))/i;

// How many times a day a habit's name says to do it: 8 for "Drink 8 glasses of
// water". Null if it doesn't, or if it's more than a daily habit can have.
export function countInTitle(title: string): number | null {
  const count = Number(COUNTED.exec(title)?.[1]);
  return count >= 2 && count <= MAX_TARGET.daily ? count : null;
}

// The new habit form with its name changed. How often follows the number in the
// name, unless it's been set to something else.
export function withTitle(draft: HabitDraft, title: string): HabitDraft {
  const followsTitle = draft.target_count === (countInTitle(draft.title) ?? 1);
  if (draft.cadence !== "daily" || draft.health_metric || !followsTitle) return { ...draft, title };
  return { ...draft, title, target_count: countInTitle(title) ?? 1 };
}

// The count to offer a habit that's checked off once a day though its name says more.
export function countToOffer(habit: HabitDraft): number | null {
  if (habit.cadence !== "daily" || habit.health_metric || habit.target_count !== 1) return null;
  return countInTitle(habit.title);
}

const STEPS = /(\d[\d,]*)\s*(k)?\s+steps\b/i;

function dailyGoal(habit: Pick<HabitRow, "title" | "cadence" | "target_count" | "health_metric" | "health_goal">) {
  // Several times a day or a week: the times are what's counted.
  if (habit.cadence !== "daily" || habit.target_count !== 1) return null;
  const metric = habit.health_metric;
  if (metric) {
    const range = HEALTH_METRICS[metric].goal;
    return range && { target: goalFor(metric, habit.health_goal), unit: range.unit };
  }
  const steps = STEPS.exec(habit.title);
  const target = steps ? Number(steps[1].replace(/,/g, "")) * (steps[2] ? 1000 : 1) : 0;
  return target > 1 ? { target, unit: "steps" } : null;
}

// Where a measured habit has got to in a day, or null if it isn't one.
// `reading` is what Apple Health has. Without one there's nothing to measure
// with, so it's none until the habit is checked off, then all.
export function habitAmount(
  habit: Parameters<typeof dailyGoal>[0],
  met: boolean,
  reading: number | null
): HabitAmount | null {
  const goal = dailyGoal(habit);
  if (!goal) return null;
  // Rounded down, so it never reads as reached before it is.
  const measured = goal.unit === "hours" ? Math.floor((reading ?? 0) * 10) / 10 : Math.floor(reading ?? 0);
  return { ...goal, done: measured > 0 ? measured : met ? goal.target : 0 };
}

const number = (n: number) => n.toLocaleString("en-US");

// "4,210" and "/10,000".
export function amountParts({ done, target }: HabitAmount): [string, string] {
  return [number(done), `/${number(target)}`];
}

// "4,210 of 10,000 steps".
export function amountLabel({ done, target, unit }: HabitAmount): string {
  return `${number(done)} of ${number(target)} ${unit}`;
}
