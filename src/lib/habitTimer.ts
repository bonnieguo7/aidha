// Timers for timed habits. They're kept on the phone as the moment they end, so
// they carry on while the app is closed; one that has run out checks the habit
// off, dated to when it ended.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { refreshHabitReminders } from "./habitReminders";
import { habitProgress } from "./habits";
import { addCheckin, fetchHabitCheckins, fetchHabits } from "./habitsApi";
import { ensureNotificationPermission } from "./notifications";
import { supabase } from "./supabase";

export interface HabitTimer {
  habitId: string;
  title: string;
  totalMs: number;
  // Null while paused, when `leftMs` says how much is left.
  endsAt: number | null;
  leftMs: number;
  // Whether the phone can say when it's done.
  notify: boolean;
}

type Timers = Record<string, HabitTimer>;

const KEY = "habit_timers";
const notificationId = (habitId: string) => `habit-timer:${habitId}`;

export function timeLeft(timer: HabitTimer, now: number): number {
  return timer.endsAt === null ? timer.leftMs : Math.max(0, timer.endsAt - now);
}

// Told after any change; `checkedOff` is the habit a finished timer checked off.
type Listener = (checkedOff: string | null) => void;
const listeners = new Set<Listener>();
export function subscribeTimers(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const tell = (checkedOff: string | null = null) => listeners.forEach((listener) => listener(checkedOff));

async function read(): Promise<Timers> {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) ?? "{}") as Timers;
  } catch {
    return {};
  }
}

// One change at a time, so two can't overwrite each other or check off twice.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.catch(() => {});
  return next;
}

// Wakes up for the next one to run out while the app is open.
let wake: ReturnType<typeof setTimeout> | undefined;
function arm(timers: Timers): void {
  clearTimeout(wake);
  const ends = Object.values(timers).flatMap((t) => (t.endsAt !== null && t.endsAt > Date.now() ? [t.endsAt] : []));
  if (ends.length > 0) wake = setTimeout(() => finishDueTimers(), Math.min(...ends) - Date.now() + 100);
}

async function write(timers: Timers): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(timers));
  arm(timers);
}

async function cancelNotification(habitId: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(notificationId(habitId)).catch(() => {});
}

async function scheduleNotification(timer: HabitTimer): Promise<void> {
  if (!timer.notify || timer.endsAt === null) return;
  await Notifications.scheduleNotificationAsync({
    identifier: notificationId(timer.habitId),
    content: { title: "Time's up", body: `${timer.title} is done.`, sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(timer.endsAt) },
  }).catch(() => {});
}

export async function getTimer(habitId: string): Promise<HabitTimer | null> {
  return (await read())[habitId] ?? null;
}

async function put(timer: HabitTimer): Promise<void> {
  await cancelNotification(timer.habitId);
  await write({ ...(await read()), [timer.habitId]: timer });
  await scheduleNotification(timer);
  tell();
}

export async function startTimer(habit: { id: string; title: string }, minutes: number): Promise<void> {
  const notify = await ensureNotificationPermission().catch(() => false);
  const totalMs = minutes * 60_000;
  await inTurn(() =>
    put({ habitId: habit.id, title: habit.title, totalMs, endsAt: Date.now() + totalMs, leftMs: totalMs, notify })
  );
}

export function pauseTimer(habitId: string): Promise<void> {
  return inTurn(async () => {
    const timer = (await read())[habitId];
    if (timer) await put({ ...timer, endsAt: null, leftMs: timeLeft(timer, Date.now()) });
  });
}

export function resumeTimer(habitId: string): Promise<void> {
  return inTurn(async () => {
    const timer = (await read())[habitId];
    if (timer) await put({ ...timer, endsAt: Date.now() + timer.leftMs });
  });
}

export function clearTimer(habitId: string): Promise<void> {
  return inTurn(async () => {
    const timers = await read();
    if (!timers[habitId]) return;
    delete timers[habitId];
    await cancelNotification(habitId);
    await write(timers);
    tell();
  });
}

// Checks off the habits whose timers have run out. One that can't be saved
// stays, to be tried again the next time.
export function finishDueTimers(): Promise<void> {
  return inTurn(async () => {
    const timers = await read();
    const due = Object.values(timers).filter((t) => t.endsAt !== null && t.endsAt <= Date.now());
    if (due.length === 0) {
      arm(timers);
      return;
    }
    const since = new Date(new Date().getFullYear() - 1, new Date().getMonth(), 1);
    const [habits, checkins] = await Promise.all([fetchHabits(), fetchHabitCheckins(since)]);
    if (!habits.data || !checkins) return;

    const checkedOff: string[] = [];
    for (const timer of due) {
      const habit = habits.data.find((h) => h.id === timer.habitId);
      const at = new Date(timer.endsAt!);
      const times = checkins.filter((c) => c.habit_id === timer.habitId).map((c) => c.completed_at);
      // Deleted, or already done some other way: just drop the timer.
      if (habit && !habitProgress(habit, times, at).met) {
        const { data } = await addCheckin(habit.id, at);
        if (!data) continue;
        checkedOff.push(habit.id);
      }
      delete timers[timer.habitId];
    }
    await write(timers);
    if (checkedOff.length > 0) refreshHabitReminders();
    checkedOff.forEach((id) => tell(id));
    tell();
  });
}

// The habit's timer, re-rendering while it counts down.
export function useHabitTimer(habitId: string): { timer: HabitTimer | null; left: number } {
  const [timer, setTimer] = useState<HabitTimer | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let current = true;
    const load = () =>
      getTimer(habitId).then((t) => {
        if (!current) return;
        setNow(Date.now());
        setTimer(t);
      });
    load();
    const unsubscribe = subscribeTimers(load);
    return () => {
      current = false;
      unsubscribe();
    };
  }, [habitId]);

  const running = timer !== null && timer.endsAt !== null;
  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [running]);

  return { timer, left: timer ? timeLeft(timer, now) : 0 };
}

// Nothing started by one account should check anything off under the next.
supabase.auth?.onAuthStateChange?.((event) => {
  if (event !== "SIGNED_OUT") return;
  inTurn(async () => {
    await Promise.all(Object.keys(await read()).map(cancelNotification));
    await write({});
    tell();
  });
});
