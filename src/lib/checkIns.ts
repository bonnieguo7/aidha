import { dayKey, planHabitReminders } from "./habits";
import type { HabitCheckin, HabitRow } from "../types/habit";
import type { TaskRow } from "../types/task";

// Aidha's check-ins through the day: a few short notifications about the habits
// still open (and how many tasks are left), plus the morning debrief. This file
// decides when they go out and what they say; habitReminders.ts schedules them.

export type CheckInLevel = "off" | "light" | "normal" | "often";

interface Slot {
  time: string;
  title: string;
}

// "Around the day, but not too often."
export const CHECK_IN_SLOTS: Record<CheckInLevel, Slot[]> = {
  off: [],
  light: [{ time: "18:00", title: "Evening check-in" }],
  normal: [
    { time: "13:00", title: "Midday check-in" },
    { time: "20:00", title: "Evening check-in" },
  ],
  often: [
    { time: "11:30", title: "Late-morning check-in" },
    { time: "15:30", title: "Afternoon check-in" },
    { time: "20:00", title: "Evening check-in" },
  ],
};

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
const NAMED_HABITS = 2;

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

export function checkInBody(openHabits: string[], tasksLeft: number): string | null {
  if (openHabits.length === 0 && tasksLeft === 0) return null;
  const parts: string[] = [];
  if (openHabits.length > 0) {
    const named = openHabits.slice(0, NAMED_HABITS).join(", ");
    const more = openHabits.length > NAMED_HABITS ? ` +${openHabits.length - NAMED_HABITS} more` : "";
    parts.push(`Still open: ${named}${more}.`);
  } else {
    parts.push("Habits are done 🎉");
  }
  if (tasksLeft > 0) parts.push(`${count(tasksLeft, "task")} left today.`);
  parts.push("Tap to check off.");
  return parts.join(" ");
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
    const tasksLeft = tasksLeftOn(tasks, day, now).length;
    let previous: number | null = null;

    if (debriefTime) {
      const date = atTime(day, debriefTime);
      const events = tasks.filter((t) => t.type === "event" && t.datetime && dayKey(new Date(t.datetime)) === dayKey(day)).length;
      const open = habitsOpenAt(habits, checkins, date).length;
      previous = date.getTime();
      if (date > now) {
        planned.push({
          kind: "debrief",
          date,
          title: "☀️ Your morning debrief",
          body: `${count(events, "event")}, ${count(tasksLeft, "task")} and ${count(open, "habit")} today. Tap to read.`,
        });
      }
    }

    for (const slot of CHECK_IN_SLOTS[level]) {
      const date = clearOfEvents(atTime(day, slot.time), tasks);
      if (date <= now || dayKey(date) !== dayKey(day) || date.getHours() >= LATEST_HOUR) continue;
      if (previous !== null && Math.abs(date.getTime() - previous) < minutes(MIN_GAP_MINUTES)) continue;
      const body = checkInBody(habitsOpenAt(habits, checkins, date).map((h) => h.title), tasksLeft);
      if (!body) continue;
      previous = date.getTime();
      planned.push({ kind: "checkin", date, title: slot.title, body });
    }
  }
  return planned.sort((a, b) => a.date.getTime() - b.date.getTime());
}
