import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useAccomplishments } from "./AccomplishmentsContext";
import { syncHabitReminders } from "./habitReminders";
import { dayKey, habitProgress, latestCheckinThisPeriod, type HabitProgress } from "./habits";
import { addCheckin, fetchHabitCheckins, fetchHabits, removeCheckin } from "./habitsApi";
import { habitAmount, type HabitAmount } from "./habitAmount";
import { healthAvailable, readHealthDay } from "./health";
import { syncHealthHabits } from "./healthSync";
import { subscribeTimers } from "./habitTimer";
import type { HabitCheckin, HabitRow, HealthMetric } from "../types/habit";

export interface HabitStatus {
  habit: HabitRow;
  progress: HabitProgress;
  // Today's steps, minutes or hours, for a habit that's measured.
  amount: HabitAmount | null;
}

// What Apple Health has for one day.
export interface HealthReadings {
  day: string;
  values: Partial<Record<HealthMetric, number | null>>;
}

async function readToday(habits: HabitRow[]): Promise<HealthReadings> {
  const now = new Date();
  const metrics = [...new Set(habits.flatMap((h) => h.health_metric ?? []))];
  const values = await Promise.all(metrics.map(async (m) => [m, await readHealthDay(m, now)] as const));
  return { day: dayKey(now), values: Object.fromEntries(values) };
}

// How far back check-ins are loaded - enough for streaks of up to a year.
function lookbackStart(now: Date): Date {
  return new Date(now.getFullYear() - 1, now.getMonth(), 1);
}

export function statusesFor(
  habits: HabitRow[],
  checkins: HabitCheckin[],
  now: Date,
  readings: HealthReadings | null = null
): HabitStatus[] {
  const since = lookbackStart(now);
  const byHabit = new Map<string, string[]>();
  for (const c of checkins) {
    const list = byHabit.get(c.habit_id) ?? [];
    list.push(c.completed_at);
    byHabit.set(c.habit_id, list);
  }
  const today = dayKey(now);
  return habits.map((habit) => {
    const times = byHabit.get(habit.id) ?? [];
    const progress = habitProgress(habit, times, now, since);
    const reading = habit.health_metric && readings?.day === today ? readings.values[habit.health_metric] : null;
    return {
      habit,
      progress,
      amount: habitAmount(habit, progress.met, reading ?? null),
    };
  });
}

// The user's habits with this period's progress and streaks. Reloads whenever
// the screen using it comes into focus, and re-plans habit reminders after each
// load and check-in so they match what's left to do.
// `stamp: false` checks in without the stamp.
export function useHabits({ stamp = true }: { stamp?: boolean } = {}) {
  const { recordCheckin, recordCheckinRemoved, refresh: refreshAccomplishments } = useAccomplishments();
  const [habits, setHabits] = useState<HabitRow[]>([]);
  const [checkins, setCheckins] = useState<HabitCheckin[]>([]);
  const [readings, setReadings] = useState<HealthReadings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Habit ids with a check-in being saved, so a double tap can't add two.
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const loadId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++loadId.current;
    const [habitsResult, checkinRows] = await Promise.all([fetchHabits(), fetchHabitCheckins(lookbackStart(new Date()))]);
    if (id !== loadId.current) return;
    setIsLoading(false);
    if (habitsResult.error || !habitsResult.data || !checkinRows) {
      setError(habitsResult.error ?? "Couldn't load your habits.");
      return;
    }
    setError(null);
    setHabits(habitsResult.data);
    setCheckins(checkinRows);
    syncHabitReminders(habitsResult.data, checkinRows);
    // Shown first, then again if Apple Health had something to check off.
    if (!healthAvailable() || !habitsResult.data.some((h) => h.health_metric)) return;
    if (await syncHealthHabits()) {
      refreshAccomplishments();
      await reload();
      return;
    }
    // After the sync, which is what asks for access.
    setReadings(await readToday(habitsResult.data));
  }, [refreshAccomplishments]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  // Coming back to the app, say after a walk.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") reload();
    });
    return () => subscription.remove();
  }, [reload]);

  // A timer that ran out has checked a habit off.
  useEffect(
    () =>
      subscribeTimers((checkedOff) => {
        if (checkedOff) reload();
      }),
    [reload]
  );

  const statuses = useMemo(() => statusesFor(habits, checkins, new Date(), readings), [habits, checkins, readings]);

  const setBusy = useCallback((id: string, busy: boolean) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const checkIn = useCallback(
    async (habit: HabitRow): Promise<string | null> => {
      if (busyIds.has(habit.id)) return null;
      setBusy(habit.id, true);
      const { data, error: insertError } = await addCheckin(habit.id);
      setBusy(habit.id, false);
      if (insertError || !data) return insertError ?? "Couldn't save the check-in.";

      // A reload started before this check-in would come back without it.
      loadId.current += 1;
      const nextCheckins = [...checkins, data];
      setCheckins(nextCheckins);
      const [status] = statusesFor([habit], nextCheckins, new Date());
      recordCheckin(habit, status.progress, { stamp });
      syncHabitReminders(habits, nextCheckins);
      return null;
    },
    [busyIds, checkins, habits, recordCheckin, setBusy, stamp]
  );

  // Takes back the most recent check-in of the current period - for a
  // mis-tap. Does nothing if there's none this period.
  const uncheck = useCallback(
    async (habit: HabitRow): Promise<string | null> => {
      if (busyIds.has(habit.id)) return null;
      const latest = latestCheckinThisPeriod(
        habit.cadence,
        checkins.filter((c) => c.habit_id === habit.id),
        new Date()
      );
      if (!latest) return null;
      setBusy(habit.id, true);
      const removeError = await removeCheckin(latest.id);
      setBusy(habit.id, false);
      if (removeError) return removeError;

      loadId.current += 1;
      const nextCheckins = checkins.filter((c) => c.id !== latest.id);
      setCheckins(nextCheckins);
      recordCheckinRemoved();
      syncHabitReminders(habits, nextCheckins);
      return null;
    },
    [busyIds, checkins, habits, recordCheckinRemoved, setBusy]
  );

  return { statuses, isLoading, error, reload, checkIn, uncheck, busyIds };
}
