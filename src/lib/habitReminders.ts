import * as Notifications from "expo-notifications";
import { planCheckIns } from "./checkIns";
import { planHabitReminders, reminderBody } from "./habits";
import { fetchHabitCheckins, fetchHabits } from "./habitsApi";
import { fetchCheckinSettings } from "./morningCheckin";
import { hasNotificationPermission } from "./notifications";
import { supabase } from "./supabase";
import type { HabitCheckin, HabitRow } from "../types/habit";
import type { TaskRow } from "../types/task";

// The app's habit-related notifications, all planned ahead on the phone and
// re-planned whenever habits, check-ins or settings change (and each time Today
// loads), so none asks about something already done:
//
// - with daily check-ins on, a few short check-ins a day replace the separate
//   habit reminders;
// - with them off, each habit's own reminder is scheduled;
// - with the morning debrief on, one notification at its time.
//
// Task reminders and "time to leave" alerts are scheduled elsewhere and are
// never touched here.
const PREFIXES = ["habit:", "checkin:", "debrief:"];
const HABIT_HORIZON_DAYS = 7;
const CHECK_IN_HORIZON_DAYS = 5;
// iOS keeps at most 64 pending notifications for the whole app; leave most of
// them for task reminders.
const MAX_SCHEDULED = 24;

let queue: Promise<void> = Promise.resolve();

// Replaces everything above with a fresh plan. Calls run one after another, so
// two quick check-ins can't interleave and leave duplicates. Best-effort: never
// throws, and never prompts for permission (the settings that turn
// notifications on ask for it).
export function syncHabitReminders(habits: HabitRow[], checkins: HabitCheckin[]): Promise<void> {
  queue = queue.then(() => replan(habits, checkins)).catch(() => {});
  return queue;
}

async function replan(habits: HabitRow[], checkins: HabitCheckin[]): Promise<void> {
  // If the settings or tasks can't be read (offline, say), what's already
  // scheduled is better than a guess - leave it.
  const settings = await fetchCheckinSettings();
  if (!settings) return;
  const level = settings.check_ins;
  const debriefTime = settings.enabled ? settings.send_time : null;

  let tasks: TaskRow[] = [];
  if (level !== "off" || debriefTime) {
    const { data, error } = await supabase.from("tasks").select("*").eq("is_completed", false);
    if (error) return;
    tasks = (data ?? []) as TaskRow[];
  }

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((request) => PREFIXES.some((prefix) => request.identifier.startsWith(prefix)))
      .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier))
  );
  if (!(await hasNotificationPermission())) return;

  const now = new Date();
  const checkIns = planCheckIns({
    level,
    debriefTime,
    habits,
    checkins,
    tasks,
    now,
    horizonDays: CHECK_IN_HORIZON_DAYS,
  }).map((c) => ({
    identifier: `${c.kind}:${c.date.getTime()}`,
    date: c.date,
    content: { title: c.title, body: c.body, data: { open: c.kind } },
  }));

  const habitReminders =
    level !== "off"
      ? []
      : habits
          .filter((h) => h.reminder_time && !h.archived_at)
          .flatMap((habit) => {
            const times = checkins.filter((c) => c.habit_id === habit.id).map((c) => c.completed_at);
            return planHabitReminders(habit, times, now, HABIT_HORIZON_DAYS).map((reminder) => ({
              identifier: `habit:${habit.id}:${reminder.date.getTime()}`,
              date: reminder.date,
              content: { title: habit.title, body: reminderBody(habit.cadence, reminder), data: { habitId: habit.id } },
            }));
          });

  const planned = [...checkIns, ...habitReminders]
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, MAX_SCHEDULED);

  await Promise.all(
    planned.map(({ identifier, date, content }) =>
      Notifications.scheduleNotificationAsync({
        identifier,
        content,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
      })
    )
  );
}

// Loads the user's habits and recent check-ins and re-plans everything - for
// screens that changed something without holding the full lists.
export async function refreshHabitReminders(): Promise<void> {
  const now = new Date();
  // Far enough back to cover the current week and month.
  const since = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [habits, checkins] = await Promise.all([fetchHabits(), fetchHabitCheckins(since)]);
  if (habits.data && checkins) await syncHabitReminders(habits.data, checkins);
}
