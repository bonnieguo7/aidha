import { checkInBody, clearOfEvents, habitsOpenAt, planCheckIns, tasksLeftOn } from "../checkIns";
import type { HabitRow } from "../../types/habit";
import type { TaskRow } from "../../types/task";

// Dec 3 2026 is a Thursday.
const at = (s: string) => new Date(s);
const NOW = at("2026-12-03T09:00:00");

const habit = (title: string, cadence: HabitRow["cadence"] = "daily", target_count = 1) =>
  ({ id: title, title, cadence, target_count, archived_at: null, reminder_time: null }) as HabitRow;
const item = (type: "task" | "event", title: string, when: string, extra: Partial<TaskRow> = {}) =>
  ({ id: title, title, type, datetime: at(when).toISOString(), is_completed: false, requires_downtime: false, duration_minutes: null, ...extra }) as TaskRow;
const checkin = (habitId: string, when: string) => ({ id: when, habit_id: habitId, completed_at: at(when).toISOString() });

const plan = (over: Partial<Parameters<typeof planCheckIns>[0]> = {}) =>
  planCheckIns({ level: "normal", debriefTime: null, habits: [habit("Leetcode")], checkins: [], tasks: [], now: NOW, horizonDays: 1, ...over });

describe("planCheckIns", () => {
  it("checks in a couple of times a day about open habits", () => {
    expect(plan().map((c) => [c.date, c.title])).toEqual([
      [at("2026-12-03T13:00:00"), "Midday check-in"],
      [at("2026-12-03T20:00:00"), "Evening check-in"],
    ]);
    expect(plan()[0].body).toBe("Still open: Leetcode. Tap to check off.");
  });

  it("has fewer or more by level, and none when off", () => {
    expect(plan({ level: "light" })).toHaveLength(1);
    expect(plan({ level: "often" })).toHaveLength(3);
    expect(plan({ level: "off" })).toEqual([]);
  });

  it("stays quiet once everything is done, but not on later days", () => {
    const done = { checkins: [checkin("Leetcode", "2026-12-03T08:00:00")], horizonDays: 2 };
    expect(plan(done).map((c) => c.date.getDate())).toEqual([4, 4]);
  });

  it("skips times already past today", () => {
    expect(plan({ now: at("2026-12-03T14:00:00") }).map((c) => c.title)).toEqual(["Evening check-in"]);
  });

  it("waits until an event is over, and drops one pushed too late", () => {
    const lunch = item("event", "Lunch", "2026-12-03T12:30:00");
    expect(plan({ tasks: [lunch] })[0].date).toEqual(at("2026-12-03T13:40:00"));
    const concert = item("event", "Concert", "2026-12-03T19:30:00", { duration_minutes: 180 });
    expect(plan({ tasks: [concert] }).map((c) => c.title)).toEqual(["Midday check-in"]);
  });

  it("adds the morning debrief when it's on", () => {
    const [debrief] = plan({ debriefTime: "09:30", tasks: [item("event", "Dinner", "2026-12-03T19:00:00"), item("task", "Pay rent", "2026-12-03T17:00:00")] });
    expect(debrief).toMatchObject({ kind: "debrief", date: at("2026-12-03T09:30:00") });
    expect(debrief.body).toBe("1 event, 1 task and 1 habit today. Tap to read.");
  });

  it("never asks how an event went", () => {
    const text = plan({ tasks: [item("event", "Lunch", "2026-12-03T10:00:00")], level: "often" }).map((c) => c.body).join(" ");
    expect(text).not.toMatch(/lunch|how did/i);
  });
});

describe("habitsOpenAt", () => {
  it("asks about a weekly habit only when days are running out", () => {
    const weekly = [habit("Bathroom", "weekly")];
    expect(habitsOpenAt(weekly, [], at("2026-12-03T13:00:00"))).toEqual([]);
    expect(habitsOpenAt(weekly, [], at("2026-12-06T13:00:00"))).toHaveLength(1);
  });
});

describe("tasksLeftOn / clearOfEvents / checkInBody", () => {
  it("counts that day's tasks, and overdue ones only for today", () => {
    const tasks = [item("task", "Old", "2026-12-01T10:00:00"), item("task", "Today", "2026-12-03T17:00:00"), item("task", "Fri", "2026-12-04T10:00:00")];
    expect(tasksLeftOn(tasks, NOW, NOW).map((t) => t.title)).toEqual(["Old", "Today"]);
    expect(tasksLeftOn(tasks, at("2026-12-04T09:00:00"), NOW).map((t) => t.title)).toEqual(["Fri"]);
  });

  it("moves past back-to-back events", () => {
    const events = [item("event", "A", "2026-12-03T12:45:00", { duration_minutes: 30 }), item("event", "B", "2026-12-03T13:20:00", { duration_minutes: 40 })];
    expect(clearOfEvents(at("2026-12-03T13:00:00"), events)).toEqual(at("2026-12-03T14:10:00"));
  });

  it("names a couple of habits and counts the rest", () => {
    expect(checkInBody(["A", "B", "C", "D"], 2)).toBe("Still open: A, B +2 more. 2 tasks left today. Tap to check off.");
    expect(checkInBody([], 1)).toBe("Habits are done 🎉 1 task left today. Tap to check off.");
    expect(checkInBody([], 0)).toBeNull();
  });
});
