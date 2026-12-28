import type { ChatChange, ChatContext } from "../../supabase/functions/_shared/chatChanges";
import { completeTask } from "./completeTask";
import { refreshHabitReminders } from "./habitReminders";
import { checkinTimeFor, dayKey, habitProgress, type HabitProgress } from "./habits";
import { addCheckin, fetchHabitCheckins, fetchHabits } from "./habitsApi";
import { isoToLocalNaive, localNaiveToUtcIso } from "./localDatetime";
import { getCurrentUserLocation } from "./locationPermission";
import { updateDepartureForTask } from "./scheduleDeparture";
import { supabase } from "./supabase";
import { syncDueNotification } from "./syncDueNotification";
import type { HabitCheckin, HabitRow } from "../types/habit";
import type { TaskRow } from "../types/task";

export type { ChatChange };

const MAX_ITEMS = 60;
const MAX_HABITS = 40;

// What the refs sent to the AI stand for, kept on the phone.
export interface ChatSnapshot {
  context: ChatContext;
  tasks: Map<string, TaskRow>;
  habits: Map<string, HabitRow>;
  checkins: HabitCheckin[];
}

function lookback(now: Date): Date {
  return new Date(now.getFullYear() - 1, now.getMonth(), 1);
}

// Dated items first, soonest (and overdue) at the top, then undated ones. Only
// titles, times and habit progress go to the AI - no places or notes.
export function snapshotFrom(
  tasks: TaskRow[],
  habits: HabitRow[],
  checkins: HabitCheckin[],
  now: Date,
  // Tasks the conversation is about, which are listed even when there are many.
  pinned: string[] = []
): ChatSnapshot {
  const sorted = [...tasks].sort((a, b) => (a.datetime ?? "9999").localeCompare(b.datetime ?? "9999"));
  const chosen = new Set(
    [...sorted.filter((t) => pinned.includes(t.id)), ...sorted.filter((t) => !pinned.includes(t.id))].slice(0, MAX_ITEMS)
  );
  const ordered = sorted.filter((t) => chosen.has(t));
  const taskRefs = new Map(ordered.map((t, i) => [`t${i + 1}`, t]));
  const habitRefs = new Map(habits.slice(0, MAX_HABITS).map((h, i) => [`h${i + 1}`, h]));

  return {
    tasks: taskRefs,
    habits: habitRefs,
    checkins,
    context: {
      items: [...taskRefs].map(([ref, t]) => ({
        ref,
        type: t.type,
        title: t.title.slice(0, 200),
        when: isoToLocalNaive(t.datetime)?.slice(0, 16) ?? null,
        repeats: Boolean(t.recurring_frequency),
      })),
      habits: [...habitRefs].map(([ref, h]) => {
        const times = checkins.filter((c) => c.habit_id === h.id).map((c) => c.completed_at);
        const progress = habitProgress(h, times, now);
        return { ref, title: h.title.slice(0, 200), cadence: h.cadence, done: progress.done, target: progress.target };
      }),
    },
  };
}

// Null if the user's items can't be loaded; the chat then just creates new ones.
export async function loadChatSnapshot(pinned: string[] = []): Promise<ChatSnapshot | null> {
  const now = new Date();
  const [tasks, habits, checkins] = await Promise.all([
    supabase.from("tasks").select("*").eq("is_completed", false),
    fetchHabits(),
    fetchHabitCheckins(lookback(now)),
  ]);
  if (tasks.error || !habits.data || !checkins) return null;
  return snapshotFrom((tasks.data ?? []) as TaskRow[], habits.data, checkins, now, pinned);
}

function dayWords(day: Date, now: Date): string {
  const diff = Math.round(
    (new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86_400_000
  );
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  return day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export interface ChangeLine {
  action: ChatChange["action"];
  label: string;
  title: string;
  detail: string | null;
}

// How a proposed change reads on the confirmation card. Null if what it refers
// to isn't in the snapshot.
export function describeChange(change: ChatChange, snapshot: ChatSnapshot, now: Date): ChangeLine | null {
  if (change.action === "check_in") {
    const habit = snapshot.habits.get(change.ref);
    if (!habit) return null;
    const [y, m, d] = change.date.split("-").map(Number);
    return { action: change.action, label: "Check off habit", title: habit.title, detail: `For ${dayWords(new Date(y, m - 1, d), now)}` };
  }
  const task = snapshot.tasks.get(change.ref);
  if (!task) return null;
  if (change.action === "complete") {
    return {
      action: change.action,
      label: task.type === "event" ? "Mark event done" : "Mark task done",
      title: task.title,
      detail: task.recurring_frequency ? "The next one will be scheduled" : null,
    };
  }
  if (change.action === "rename") {
    return { action: change.action, label: "Rename", title: task.title, detail: `To "${change.title}"` };
  }
  const next = new Date(localNaiveToUtcIso(change.datetime));
  const before = task.datetime ? new Date(task.datetime) : null;
  const words = (d: Date) => `${dayWords(d, now)} at ${clock(d)}`;
  return {
    action: change.action,
    label: "Move",
    title: task.title,
    detail: before ? `${words(before)} → ${words(next)}` : `To ${words(next)}`,
  };
}

export interface ApplyResult {
  // Past-tense lines for what happened, and what didn't.
  done: string[];
  failed: string[];
  completedTasks: TaskRow[];
  // `at` is when each one counts for.
  checkins: { habit: HabitRow; progress: HabitProgress; today: boolean; at: string }[];
}

// Reminders are best-effort: the change itself has already been saved.
async function refreshReminders(task: TaskRow): Promise<void> {
  try {
    const updated = await syncDueNotification(task);
    if (updated.location_raw_text) {
      const location = await getCurrentUserLocation();
      if (location) await updateDepartureForTask(updated, location);
    }
  } catch (err) {
    console.error("applyChanges: reminder update failed", err);
  }
}

// Carries out confirmed changes one at a time, with the same side effects as
// doing them by hand (next occurrences, reminders, "leaving by"). One failing
// doesn't stop the rest.
export async function applyChanges(changes: ChatChange[], snapshot: ChatSnapshot, now: Date): Promise<ApplyResult> {
  const result: ApplyResult = { done: [], failed: [], completedTasks: [], checkins: [] };
  const checkins = [...snapshot.checkins];
  let habitsChanged = false;

  for (const change of changes) {
    if (change.action === "check_in") {
      const habit = snapshot.habits.get(change.ref);
      if (!habit) continue;
      const [y, m, d] = change.date.split("-").map(Number);
      const day = new Date(y, m - 1, d);
      const isToday = change.date === dayKey(now);
      const times = () => checkins.filter((c) => c.habit_id === habit.id).map((c) => c.completed_at);
      // Already at the goal for that day or period: nothing to add.
      if (habitProgress(habit, times(), checkinTimeFor(day, now)).met) {
        result.done.push(`${habit.title} was already checked off`);
        continue;
      }
      const { data, error } = await addCheckin(habit.id, checkinTimeFor(day, now));
      if (error || !data) {
        result.failed.push(`Couldn't check off ${habit.title}`);
        continue;
      }
      checkins.push(data);
      habitsChanged = true;
      result.checkins.push({ habit, progress: habitProgress(habit, times(), now), today: isToday, at: data.completed_at });
      result.done.push(`Checked off ${habit.title}${isToday ? "" : ` for ${dayWords(day, now)}`}`);
      continue;
    }

    const task = snapshot.tasks.get(change.ref);
    if (!task) continue;

    if (change.action === "complete") {
      const outcome = await completeTask(task);
      if (outcome.error) result.failed.push(`Couldn't mark ${task.title} done`);
      else if (!outcome.completed) result.done.push(`${task.title} was already done`);
      else {
        result.completedTasks.push(task);
        result.done.push(`Marked ${task.title} done`);
      }
      continue;
    }

    if (change.action === "rename") {
      const { data, error } = await supabase.from("tasks").update({ title: change.title }).eq("id", task.id).select().single();
      if (error || !data) {
        result.failed.push(`Couldn't rename ${task.title}`);
        continue;
      }
      result.done.push(`Renamed ${task.title} to ${change.title}`);
      await refreshReminders(data as TaskRow);
      continue;
    }

    const datetime = localNaiveToUtcIso(change.datetime);
    const { data, error } = await supabase
      .from("tasks")
      // A move gives it a definite time, so it's no longer a "whenever" task.
      .update({ datetime, date_certainty: "exact", requires_downtime: false })
      .eq("id", task.id)
      .select()
      .single();
    if (error || !data) {
      result.failed.push(`Couldn't move ${task.title}`);
      continue;
    }
    const when = new Date(datetime);
    result.done.push(`Moved ${task.title} to ${dayWords(when, now)} at ${clock(when)}`);
    await refreshReminders(data as TaskRow);
  }

  if (habitsChanged) refreshHabitReminders();
  return result;
}
