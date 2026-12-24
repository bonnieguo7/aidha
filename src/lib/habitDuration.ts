// How long a timer for a habit should run, read from its name ("Tidy up for 10
// minutes"), and how the countdown reads. No imports beyond types.
import type { HabitDraft } from "../types/habit";

// Longer than this isn't something to sit and time.
const MAX_MINUTES = 180;
const AMOUNT = /(\d+(?:\.\d+)?)[\s-]*(hours?|hrs?|minutes?|mins?)\b/gi;

export function timerMinutes(habit: Pick<HabitDraft, "title" | "health_metric">): number | null {
  // Nobody starts a timer for sleeping, or for not doing something.
  if (habit.health_metric === "sleep_hours") return null;
  if (/\bsleep/i.test(habit.title) || /^\s*(no|don't|avoid)\b/i.test(habit.title)) return null;
  let minutes = 0;
  for (const [, amount, unit] of habit.title.matchAll(AMOUNT)) {
    minutes += Number(amount) * (unit.toLowerCase().startsWith("h") ? 60 : 1);
  }
  minutes = Math.round(minutes);
  return minutes >= 1 && minutes <= MAX_MINUTES ? minutes : null;
}

// "9:05", or "1:02:00" from an hour up. Rounds up, so it reaches 0:00 only at the end.
export function countdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}
