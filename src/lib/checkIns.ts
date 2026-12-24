import { dayKey, habitProgress, planHabitReminders } from "./habits";
import type { HabitCheckin, HabitRow } from "../types/habit";
import type { TaskRow } from "../types/task";

// Aidha's check-ins through the day: a few short notifications about what's
// still open, plus the morning debrief. This file decides when they go out and
// what they say; habitReminders.ts schedules them.
//
// Times and wording differ from day to day, but are worked out from the date,
// so planning again (which happens often) lands on the same ones. Before noon
// habits are left out - there's hardly been a chance to do them.

export type CheckInLevel = "off" | "light" | "normal" | "often";

type Part = "morning" | "midday" | "afternoon" | "evening";

interface Slot {
  // Roughly when; each day lands somewhere around it.
  time: string;
  part: Part;
}

// "Around the day, but not too often."
export const CHECK_IN_SLOTS: Record<CheckInLevel, Slot[]> = {
  off: [],
  light: [{ time: "18:00", part: "evening" }],
  normal: [
    { time: "13:00", part: "midday" },
    { time: "20:00", part: "evening" },
  ],
  often: [
    { time: "11:30", part: "morning" },
    { time: "15:30", part: "afternoon" },
    { time: "20:00", part: "evening" },
  ],
};

// How far either side of its time a check-in can land, in steps of five minutes.
export const SPREAD_MINUTES = 45;

const TITLES: Record<Part, string[]> = {
  morning: ["Morning check-in", "How's the morning?", "Quick pulse check"],
  midday: ["Midday check-in", "Halfway there?", "Lunch-break check", "How's it going?"],
  afternoon: ["Afternoon check-in", "Second wind?", "Quick pulse check", "How's it going?"],
  evening: ["Evening check-in", "Wrapping up?", "Before you call it a day", "Last lap"],
};
const DEBRIEF_TITLES = ["☀️ Your morning debrief", "☀️ Here's your day", "☀️ Today's game plan", "☀️ Morning! Here's today"];

// A number that's always the same for the same text (FNV-1a).
function seed(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

function pick<T>(options: T[], key: string): T {
  return options[seed(key) % options.length];
}

export interface PlannedCheckIn {
  kind: "checkin" | "debrief";
  date: Date;
  title: string;
  body: string;
}

// A check-in pushed past this by an event is dropped rather than sent late.
const LATEST_HOUR = 22;
const MINUTES_AFTER_EVENT = 10;
// An event with no length is taken to last this long.
const DEFAULT_EVENT_MINUTES = 60;
const MIN_GAP_MINUTES = 60;
// A streak worth mentioning.
const STREAK_WORTH_KEEPING = 3;

const minutes = (n: number) => n * 60_000;

function atTime(day: Date, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
}

// Nudges a time to just after any event it would interrupt.
export function clearOfEvents(when: Date, tasks: TaskRow[]): Date {
  const events = tasks
    .filter((t) => t.type === "event" && t.datetime && !t.requires_downtime)
    .map((t) => {
      const start = new Date(t.datetime!).getTime();
      return { start, end: start + minutes(t.duration_minutes ?? DEFAULT_EVENT_MINUTES) };
    })
    .sort((a, b) => a.start - b.start);
  let time = when.getTime();
  for (const event of events) {
    if (time >= event.start - minutes(5) && time < event.end + minutes(MINUTES_AFTER_EVENT)) {
      time = event.end + minutes(MINUTES_AFTER_EVENT);
    }
  }
  return new Date(time);
}

// Tasks with a date on `day` that aren't done; for today, overdue ones too.
export function tasksLeftOn(tasks: TaskRow[], day: Date, now: Date): TaskRow[] {
  const key = dayKey(day);
  const isToday = key === dayKey(now);
  return tasks.filter((t) => {
    if (t.type !== "task" || t.is_completed || !t.datetime) return false;
    const due = dayKey(new Date(t.datetime));
    return due === key || (isToday && !t.requires_downtime && due < key);
  });
}

// The habits worth asking about at `when`: daily ones not done that day, and
// weekly or monthly ones that are running out of days.
export function habitsOpenAt(habits: HabitRow[], checkins: HabitCheckin[], when: Date): HabitRow[] {
  const time = `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}`;
  const justBefore = new Date(when.getTime() - 1000);
  return habits.filter((habit) => {
    if (habit.archived_at) return false;
    const times = checkins.filter((c) => c.habit_id === habit.id).map((c) => c.completed_at);
    return planHabitReminders({ ...habit, reminder_time: time }, times, justBefore, 1).length > 0;
  });
}

function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export interface OpenHabit {
  title: string;
  // Days in a row so far; 0 for weekly and monthly ones.
  streak: number;
}

export interface CheckInFacts {
  part: Part;
  // Picks the wording: the day and slot.
  key: string;
  habits: OpenHabit[];
  // Habits already checked off that day.
  habitsDone: number;
  tasks: string[];
  // The next event later that day, as "Dinner at 7:00 PM".
  nextEvent: string | null;
}

function habitSentence({ part, key, habits, habitsDone }: CheckInFacts): string | null {
  if (habits.length === 0) return habitsDone > 0 ? "Habits are done for today 🎉" : null;
  const late = part === "evening";
  const streak = [...habits].sort((a, b) => b.streak - a.streak)[0];
  // A streak on the line matters most late in the day.
  if (streak.streak >= STREAK_WORTH_KEEPING && (late || seed(`${key}:streak`) % 2 === 0)) {
    return late
      ? `Your ${streak.streak}-day “${streak.title}” streak is on the line.`
      : `Keep your ${streak.streak}-day “${streak.title}” streak going today.`;
  }
  // Not always the same habit first.
  const { title } = pick(habits, `${key}:habit`);
  const others = habits.length - 1;
  const more = others > 0 ? ` (+${others} more)` : "";
  if (habitsDone > 0 && others > 0) return `${habitsDone} down, ${habits.length} to go. Next up: ${title}?`;
  return pick(
    late
      ? [`Still time for ${title}${more}.`, `One more before bed: ${title}?${more}`, `End on a win: ${title}${more}.`]
      : [`Got a few minutes for ${title}?${more}`, `How about ${title} next?${more}`, `${title} is still open${more}.`],
    `${key}:line`
  );
}

function otherSentence({ key, tasks, nextEvent }: CheckInFacts): string | null {
  const named =
    tasks.length === 0
      ? null
      : tasks.length === 1
        ? `“${tasks[0]}” is still on your list.`
        : pick(
            [`${count(tasks.length, "task")} left today.`, `“${pick(tasks, `${key}:task`)}” and ${tasks.length - 1} more to go.`],
            `${key}:tasks`
          );
  const coming = nextEvent ? `${nextEvent} is coming up.` : null;
  if (named && coming) return pick([named, `${coming} ${named}`], `${key}:event`);
  return named ?? coming;
}

// Null when there's nothing left to ask about.
export function checkInBody(facts: CheckInFacts): string | null {
  const morning = facts.part === "morning";
  const habits = morning ? [] : facts.habits;
  if (habits.length === 0 && facts.tasks.length === 0) return null;
  const lines = [morning ? null : habitSentence(facts), otherSentence(facts)];
  return lines.filter(Boolean).join(" ");
}

function openHabitsAt(habits: HabitRow[], checkins: HabitCheckin[], when: Date): OpenHabit[] {
  return habitsOpenAt(habits, checkins, when).map((habit) => {
    const times = checkins.filter((c) => c.habit_id === habit.id).map((c) => c.completed_at);
    return { title: habit.title, streak: habit.cadence === "daily" ? habitProgress(habit, times, when).streak : 0 };
  });
}

function nextEventAfter(tasks: TaskRow[], when: Date): string | null {
  const next = tasks
    .filter((t) => t.type === "event" && t.datetime && !t.requires_downtime)
    .map((t) => ({ title: t.title, start: new Date(t.datetime!) }))
    .filter((e) => e.start > when && dayKey(e.start) === dayKey(when))
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
  if (!next) return null;
  return `${next.title} at ${next.start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

export interface CheckInPlanInput {
  level: CheckInLevel;
  // Local "HH:MM" of the morning debrief, or null if it's off.
  debriefTime: string | null;
  habits: HabitRow[];
  checkins: HabitCheckin[];
  // Tasks and events not yet completed.
  tasks: TaskRow[];
  now: Date;
  horizonDays: number;
}

// Everything to schedule over the next `horizonDays` days. Nothing is planned
// for a moment with nothing left to ask about. Future days assume nothing gets
// done - the plan is redone whenever something is.
export function planCheckIns(input: CheckInPlanInput): PlannedCheckIn[] {
  const { level, debriefTime, habits, checkins, tasks, now, horizonDays } = input;
  const planned: PlannedCheckIn[] = [];

  for (let i = 0; i < horizonDays; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const dueTasks = tasksLeftOn(tasks, day, now);
    const key = dayKey(day);
    let previous: number | null = null;

    if (debriefTime) {
      const date = atTime(day, debriefTime);
      const events = tasks.filter((t) => t.type === "event" && t.datetime && dayKey(new Date(t.datetime)) === dayKey(day)).length;
      previous = date.getTime();
      if (date > now) {
        planned.push({
          kind: "debrief",
          date,
          title: pick(DEBRIEF_TITLES, `${key}:debrief`),
          body: `${count(events, "event")} and ${count(dueTasks.length, "task")} today. Tap to read.`,
        });
      }
    }

    for (const slot of CHECK_IN_SLOTS[level]) {
      const slotKey = `${key}:${slot.time}`;
      const shift = ((seed(slotKey) % (SPREAD_MINUTES * 2 / 5 + 1)) * 5) - SPREAD_MINUTES;
      const date = clearOfEvents(new Date(atTime(day, slot.time).getTime() + minutes(shift)), tasks);
      if (date <= now || dayKey(date) !== key || date.getHours() >= LATEST_HOUR) continue;
      if (previous !== null && Math.abs(date.getTime() - previous) < minutes(MIN_GAP_MINUTES)) continue;
      // Worded for when it actually goes out, which may not be when it was aimed for.
      const part: Part = date.getHours() < 12 ? "morning" : slot.part === "morning" ? "midday" : slot.part;
      const doneToday = new Set(checkins.filter((c) => dayKey(new Date(c.completed_at)) === key).map((c) => c.habit_id));
      const body = checkInBody({
        part,
        key: slotKey,
        habits: openHabitsAt(habits, checkins, date),
        habitsDone: habits.filter((h) => !h.archived_at && doneToday.has(h.id)).length,
        tasks: dueTasks.map((t) => t.title),
        nextEvent: nextEventAfter(tasks, date),
      });
      if (!body) continue;
      previous = date.getTime();
      planned.push({ kind: "checkin", date, title: pick(TITLES[part], `${slotKey}:title`), body });
    }
  }
  return planned.sort((a, b) => a.date.getTime() - b.date.getTime());
}
