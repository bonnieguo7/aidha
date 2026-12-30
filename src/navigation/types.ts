import type { ExternalEvent } from "../lib/externalEvents";
import type { NewTabParams } from "../lib/openManualForm";
import type { HabitRow } from "../types/habit";
import type { TaskRow } from "../types/task";

// Shared by the "Today" and "Tasks" tabs, which each register their own list
// screen plus this same EditTask route.
export type TasksStackParamList = {
  // The New tab's first screen.
  Chat: NewTabParams | undefined;
  TodayList: undefined;
  // This month's puzzle and the completed ones.
  Passport: undefined;
  TaskList: undefined;
  // One day hour by hour. An ISO string, since route params should stay
  // serializable.
  DaySchedule: { date: string };
  // Finished tasks and past events.
  Archive: undefined;
  EditTask: { task: TaskRow };
  // A calendar event that runs over several days, to look at rather than edit.
  CalendarEvent: { event: ExternalEvent };
  HabitDetail: { habit: HabitRow };
  // The Habits tab: the list of habits, and the page for starting a new one.
  HabitsHome: undefined;
  NewHabit: undefined;
  // The Profile tab's first screen.
  ProfileHome: undefined;
  // Tasks completed in [start, end) - ISO strings, since route params should
  // stay serializable. `title` names the period ("This week", "October").
  CompletedTasks: { title: string; start: string; end: string };
};
