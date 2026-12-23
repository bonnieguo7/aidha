import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, View } from "react-native";
import CelebrationToast, { type Celebration } from "../components/CelebrationToast";
import { completionMessage, countToday } from "./accomplishments";
import { undoCompleteTask } from "./completeTask";
import { streakLabel, type HabitProgress } from "./habits";
import { useAuth } from "./AuthContext";
import { fetchCompletionTimes } from "./fetchAccomplishments";
import { refreshHabitReminders } from "./habitReminders";
import type { HabitCadence } from "../types/habit";
import type { TaskRow } from "../types/task";

interface AccomplishmentsValue {
  // Re-reads today's count (e.g. when Today regains focus).
  refresh: () => Promise<void>;
  // Call right after a task is actually completed (see CompleteTaskResult.completed):
  // shows the "N done today" toast. Pass the next occurrence it created (null if
  // none) to offer Undo on the toast.
  recordCompletion: (task: TaskRow, next?: TaskRow | null) => void;
  // Goes up after each Undo, so a list on screen knows to reload.
  undoCount: number;
  // Call after a task is restored from the Archive.
  recordUncompletion: (task: TaskRow) => void;
  // Call right after a habit check-in is saved, with the habit's progress
  // including it: counts toward today and shows the toast (with the streak once
  // the goal is met).
  recordCheckin: (cadence: HabitCadence, progress: HabitProgress) => void;
  // Call after a habit check-in is removed.
  recordCheckinRemoved: () => void;
}

const AccomplishmentsContext = createContext<AccomplishmentsValue | undefined>(undefined);

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

// Keeps today's count of completed tasks and habit check-ins so ticking
// something off can show a quick "3 done today" toast. The weekly and monthly totals live on the Profile screen,
// which loads its own numbers.
export function AccomplishmentsProvider({ children }: { children: ReactNode }) {
  // Keyed on the user id, not the session object, so the count reloads when the
  // user changes rather than whenever the session object is recreated.
  const userId = useAuth().session?.user.id ?? null;
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  // Null until loaded. A ref, not state - nothing renders it directly.
  const todayCount = useRef<number | null>(null);
  // The day `todayCount` belongs to, so a count from yesterday isn't carried
  // past midnight.
  const countDay = useRef(startOfToday().getTime());
  const celebrationId = useRef(0);
  // Bumped on every local completion. A reload that started before one must not
  // land afterwards and overwrite the count it just added - its number is older.
  const completionGeneration = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const generation = completionGeneration.current;
    const day = startOfToday();
    const times = await fetchCompletionTimes(day);
    if (!times || generation !== completionGeneration.current) return;
    todayCount.current = countToday(times, new Date());
    countDay.current = day.getTime();
  }, [userId]);

  useEffect(() => {
    todayCount.current = null;
    refresh();
  }, [refresh]);

  // Adds one to today's count and returns the new count.
  const countOne = useCallback(() => {
    completionGeneration.current += 1;
    const today = startOfToday().getTime();
    const before = countDay.current === today ? todayCount.current ?? 0 : 0;
    todayCount.current = before + 1;
    countDay.current = today;
    return todayCount.current;
  }, []);

  const celebrate = useCallback((title: string, onUndo?: () => void) => {
    celebrationId.current += 1;
    setCelebration({ id: celebrationId.current, title, onUndo });
  }, []);

  const undo = useCallback(
    async (task: TaskRow, next: TaskRow | null) => {
      setCelebration(null);
      const error = await undoCompleteTask(task, next);
      if (error) Alert.alert("Couldn't undo", error);
      completionGeneration.current += 1;
      refresh();
      refreshHabitReminders();
      setUndoCount((n) => n + 1);
    },
    [refresh]
  );

  const recordCompletion = useCallback(
    (task: TaskRow, next?: TaskRow | null) => {
      // Only tasks count - an event can't be "done" in a way the app can verify.
      // Whatever was completed, upcoming check-ins should stop counting it.
      refreshHabitReminders();
      if (task.type !== "task") return;
      celebrate(completionMessage(countOne()), next === undefined ? undefined : () => undo(task, next));
    },
    [countOne, celebrate, undo]
  );

  const recordCheckin = useCallback(
    (cadence: HabitCadence, progress: HabitProgress) => {
      const count = countOne();
      celebrate(
        progress.met && progress.streak >= 2
          ? `🔥 ${streakLabel(cadence, progress.streak)} in a row!`
          : completionMessage(count)
      );
    },
    [countOne, celebrate]
  );

  const recordUncompletion = useCallback(
    (task: TaskRow) => {
      if (task.type !== "task") return;
      // It may have been completed on another day, so recount rather than guess.
      refresh();
    },
    [refresh]
  );

  const recordCheckinRemoved = useCallback(() => {
    refresh();
  }, [refresh]);

  return (
    <AccomplishmentsContext.Provider
      value={{ refresh, undoCount, recordCompletion, recordUncompletion, recordCheckin, recordCheckinRemoved }}
    >
      <View style={{ flex: 1 }}>
        {children}
        <CelebrationToast celebration={celebration} onDone={() => setCelebration(null)} />
      </View>
    </AccomplishmentsContext.Provider>
  );
}

export function useAccomplishments() {
  const ctx = useContext(AccomplishmentsContext);
  if (!ctx) throw new Error("useAccomplishments must be used within AccomplishmentsProvider");
  return ctx;
}
