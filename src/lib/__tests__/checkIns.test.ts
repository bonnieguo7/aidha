import { checkInBody, clearOfEvents, habitsOpenAt, planCheckIns, SPREAD_MINUTES, tasksLeftOn } from "../checkIns";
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

const near = (date: Date, time: string) => {
  expect(Math.abs(date.getTime() - at(`2026-12-03T${time}:00`).getTime())).toBeLessThanOrEqual(SPREAD_MINUTES * 60_000);
};

describe("planCheckIns", () => {
  it("checks in a couple of times a day about open habits", () => {
    const [midday, evening] = plan();
    near(midday.date, "13:00");
    near(evening.date, "20:00");
    expect(midday.body).toContain("Leetcode");
    expect(evening.body).toContain("Leetcode");
  });

  it("varies from day to day, but not from one planning to the next", () => {
    const week = plan({ horizonDays: 7 });
    expect(plan({ horizonDays: 7 })).toEqual(week);
    const times = new Set(week.map((c) => `${c.date.getHours()}:${c.date.getMinutes()}`));
    expect(times.size).toBeGreaterThan(4);
    expect(new Set(week.map((c) => c.title)).size).toBeGreaterThan(3);
    expect(new Set(week.map((c) => c.body)).size).toBeGreaterThan(2);
  });

  it("has fewer or more by level, and none when off", () => {
    const tasks = [item("task", "Pay rent", "2026-12-03T17:00:00")];
    expect(plan({ level: "light", tasks })).toHaveLength(1);
    expect(plan({ level: "often", tasks })).toHaveLength(3);
    expect(plan({ level: "off" })).toEqual([]);
  });

  it("leaves habits out before noon", () => {
    const morning = plan({ level: "often", horizonDays: 14, tasks: [item("task", "Pay rent", "2026-12-03T17:00:00")] }).filter(
      (c) => c.date.getHours() < 12
    );
    expect(morning.length).toBeGreaterThan(0);
    expect(morning.map((c) => c.body).join(" ")).not.toContain("Leetcode");
  });

  it("stays quiet once everything is done, but not on later days", () => {
    const done = { checkins: [checkin("Leetcode", "2026-12-03T08:00:00")], horizonDays: 2 };
    expect(plan(done).map((c) => c.date.getDate())).toEqual([4, 4]);
  });

  it("skips times already past today", () => {
    const [only, ...rest] = plan({ now: at("2026-12-03T15:00:00") });
    expect(rest).toEqual([]);
    near(only.date, "20:00");
  });

  it("waits until an event is over, and drops one pushed too late", () => {
    const lunch = item("event", "Lunch", "2026-12-03T12:00:00", { duration_minutes: 120 });
    expect(plan({ tasks: [lunch] })[0].date).toEqual(at("2026-12-03T14:10:00"));
    const concert = item("event", "Concert", "2026-12-03T19:00:00", { duration_minutes: 240 });
    expect(plan({ tasks: [concert] })).toHaveLength(1);
  });

  it("adds the morning debrief when it's on, without counting habits", () => {
    const [debrief] = plan({ debriefTime: "09:30", tasks: [item("event", "Dinner", "2026-12-03T19:00:00"), item("task", "Pay rent", "2026-12-03T17:00:00")] });
    expect(debrief).toMatchObject({ kind: "debrief", date: at("2026-12-03T09:30:00") });
    expect(debrief.body).toBe("1 event and 1 task today. Tap to read.");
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

  it("puts a streak first in the evening, and says nothing with nothing left", () => {
    const facts = { part: "evening" as const, key: "k", habitsDone: 0, tasks: [], nextEvent: null };
    const habits = [{ title: "Read", streak: 0 }, { title: "Walk", streak: 6 }];
    expect(checkInBody({ ...facts, habits })).toBe("Your 6-day “Walk” streak is on the line.");
    expect(checkInBody({ ...facts, habits: [] })).toBeNull();
    expect(checkInBody({ ...facts, part: "morning", habits })).toBeNull();
    expect(checkInBody({ ...facts, habits: [], habitsDone: 2, tasks: ["Pay rent"] })).toBe(
      "Habits are done for today 🎉 “Pay rent” is still on your list."
    );
  });
});
