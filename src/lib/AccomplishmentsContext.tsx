import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, View } from "react-native";
import CelebrationToast, { type Celebration } from "../components/CelebrationToast";
import PieceLanding, { type EarnedPiece } from "../components/PieceLanding";
import { completionMessage, countToday } from "./accomplishments";
import { undoCompleteTask } from "./completeTask";
import { undoDeparture } from "./departures";
import { departureVerdict, VERDICT_LABEL } from "./departureTiming";
import { isWorthCelebrating, streakLabel, type HabitProgress } from "./habits";
import { useAuth } from "./AuthContext";
import { fetchCompletionTimes } from "./fetchAccomplishments";
import { refreshHabitReminders } from "./habitReminders";
import { levelFor, monthDate, monthKey, nextMonth, readSettings, sideFor } from "./puzzle";
import { checkinEarnedPiece, fetchPieceTimes } from "./puzzleData";
import type { DepartureRow } from "../types/departure";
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
  // `piece: false` leaves out the new puzzle piece, when something else shows it.
  recordCheckin: (habit: { id: string; title: string; cadence: HabitCadence }, progress: HabitProgress, options?: { piece?: boolean }) => void;
  // Shows a habit's new piece on its own, for a check-in without a toast - if it
  // earned one. `at` is when it counts for, if not now.
  recordHabitPiece: (habitId: string, at?: Date) => void;
  // Call after a habit check-in is removed.
  recordCheckinRemoved: () => void;
  // Call right after "I left!" is saved, with the task as it was before: shows
  // the new piece, if they were in time, and offers Undo.
  recordLeft: (departure: DepartureRow, task: TaskRow) => void;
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
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // A ref, so changing the difficulty doesn't remake every callback.
  const puzzleRef = useRef(readSettings(session?.user.user_metadata));
  puzzleRef.current = readSettings(session?.user.user_metadata);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  // The puzzle piece landing on screen right now.
  const [landing, setLanding] = useState<(EarnedPiece & { id: number }) | null>(null);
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
  const landingId = useRef(0);
  // Pieces earned since one was last shown, so several at once all drop in.
  const arriving = useRef(0);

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

  // Drops the newest piece into the puzzle, once what earned it has been saved.
  const landPiece = useCallback(async (at: Date = new Date()) => {
    arriving.current += 1;
    const id = ++landingId.current;
    const month = monthKey(at);
    const times = await fetchPieceTimes(monthDate(month), nextMonth(monthDate(month)));
    // Something else was finished or undone while counting.
    if (id !== landingId.current) return;
    const earned = arriving.current;
    arriving.current = 0;
    if (!times || times.length === 0) return;
    const side = sideFor(levelFor(puzzleRef.current, month));
    const total = side * side;
    const count = Math.min(times.length, total);
    // None are new once the puzzle was already full.
    const added = Math.max(0, Math.min(earned - Math.max(0, times.length - total), count));
    setLanding({ id, month, side, count, added });
  }, []);

  // A habit's check-in earns one only if it completed the day's count.
  const recordHabitPiece = useCallback(
    async (habitId: string, at: Date = new Date()) => {
      if (await checkinEarnedPiece(habitId, at)) landPiece(at);
    },
    [landPiece]
  );

  const cancelLanding = useCallback(() => {
    landingId.current += 1;
    arriving.current = 0;
    setLanding(null);
  }, []);

  const undo = useCallback(
    async (task: TaskRow, next: TaskRow | null) => {
      setCelebration(null);
      cancelLanding();
      const error = await undoCompleteTask(task, next);
      if (error) Alert.alert("Couldn't undo", error);
      completionGeneration.current += 1;
      refresh();
      refreshHabitReminders();
      setUndoCount((n) => n + 1);
    },
    [refresh, cancelLanding]
  );

  const recordCompletion = useCallback(
    (task: TaskRow, next?: TaskRow | null) => {
      // Only tasks count - an event can't be "done" in a way the app can verify.
      // Whatever was completed, upcoming check-ins should stop counting it.
      refreshHabitReminders();
      if (task.type !== "task") return;
      celebrate(completionMessage(countOne()), next === undefined ? undefined : () => undo(task, next));
      landPiece();
    },
    [countOne, celebrate, undo, landPiece]
  );

  const recordCheckin = useCallback(
    ({ id, cadence }: { id: string; title: string; cadence: HabitCadence }, progress: HabitProgress, { piece = true } = {}) => {
      if (piece) recordHabitPiece(id);
      // Something done several times a day counts, and gets its toast, once the
      // last one is in.
      if (!isWorthCelebrating(cadence, progress)) return;
      const count = countOne();
      celebrate(
        progress.met && progress.streak >= 2
          ? `🔥 ${streakLabel(cadence, progress.streak)} in a row!`
          : completionMessage(count)
      );
    },
    [countOne, celebrate, recordHabitPiece]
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

  const recordLeft = useCallback(
    (departure: DepartureRow, task: TaskRow) => {
      const verdict = departureVerdict(new Date(departure.leaving_by), new Date(departure.left_at));
      celebrate(VERDICT_LABEL[verdict], async () => {
        setCelebration(null);
        cancelLanding();
        const error = await undoDeparture(departure, task);
        if (error) Alert.alert("Couldn't undo", error);
        setUndoCount((n) => n + 1);
      });
      if (verdict !== "late") landPiece();
    },
    [celebrate, landPiece, cancelLanding]
  );

  return (
    <AccomplishmentsContext.Provider
      value={{ refresh, undoCount, recordCompletion, recordUncompletion, recordCheckin, recordHabitPiece, recordCheckinRemoved, recordLeft }}
    >
      <View style={{ flex: 1 }}>
        {children}
        {landing && <PieceLanding key={landing.id} earned={landing} onDone={() => setLanding(null)} />}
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
