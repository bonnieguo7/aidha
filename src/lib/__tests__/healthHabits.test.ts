import { dayKey, finalizeHabit } from "../habits";
import { applyHealthData, coveredHours, healthDaysToCheck, needsHistory, parseGoal, readingLabel, sleepWindow } from "../healthHabits";
import type { HabitCheckin, HabitRow } from "../../types/habit";

const now = new Date(2026, 11, 23, 20, 0);

const habit = (over: Partial<HabitRow> = {}): HabitRow => ({
  id: "walk",
  user_id: "u",
  title: "Walk",
  cadence: "daily",
  target_count: 1,
  reminder_time: null,
  notes: null,
  archived_at: null,
  created_at: new Date(2026, 10, 1).toISOString(),
  health_metric: "steps",
  health_goal: 10000,
  health_since: "2026-12-21",
  health_checked_days: [],
  ...over,
});

const day = (d: Date) => d.getDate();
const key = (d: number) => `2026-12-${String(d).padStart(2, "0")}`;
// Already imported: the history start for `now`.
const IMPORTED = "2025-12-24";

function store(values: Record<string, number> | null) {
  const added: string[] = [];
  const saved: { health_checked_days: string[]; health_since?: string }[] = [];
  const asked: [Date, Date][] = [];
  return {
    added,
    saved,
    asked,
    read: async (_metric: unknown, from: Date, to: Date) => {
      asked.push([from, to]);
      return values && new Map(Object.entries(values));
    },
    addCheckins: async (_id: string, times: Date[]) => {
      added.push(...times.map((t) => dayKey(t)));
      return true;
    },
    saveProgress: async (_id: string, progress: { health_checked_days: string[]; health_since?: string }) => {
      saved.push(progress);
    },
  };
}

describe("healthDaysToCheck", () => {
  it("covers a year for a newly linked habit", () => {
    const days = healthDaysToCheck(habit({ health_since: null }), now);
    expect(days).toHaveLength(365);
    expect(dayKey(days[0])).toBe(IMPORTED);
  });

  it("covers the last week after that, skipping settled days", () => {
    const linked = habit({ health_since: IMPORTED, health_checked_days: [key(22)] });
    expect(healthDaysToCheck(linked, now).map(day)).toEqual([17, 18, 19, 20, 21, 23]);
    expect(healthDaysToCheck(habit({ health_metric: null }), now)).toEqual([]);
  });

  it("treats a habit linked without its history as new", () => {
    expect(needsHistory(habit({ health_since: key(23) }), now)).toBe(true);
    expect(needsHistory(habit({ health_since: IMPORTED }), new Date(2026, 11, 30))).toBe(false);
  });
});

describe("applyHealthData", () => {
  it("checks off past days that reached the goal, then remembers it has", async () => {
    const health = store({ "2026-03-05": 15000, [key(21)]: 12000, [key(22)]: 9000, [key(23)]: 10000 });
    expect(await applyHealthData([habit({ health_since: key(23) })], [], now, health)).toBe(true);
    expect(health.added).toEqual(["2026-03-05", key(21), key(23)]);
    expect(health.saved).toEqual([
      { health_checked_days: ["2026-03-05", key(21), key(23)], health_since: IMPORTED },
    ]);
  });

  it("asks for the history again if Health had nothing", async () => {
    const health = store({});
    expect(await applyHealthData([habit({ health_since: null })], [], now, health)).toBe(false);
    expect(health.saved).toEqual([]);
  });

  it("keeps the latest settled days when the history is long", async () => {
    const values: Record<string, number> = {};
    for (let back = 1; back <= 60; back++) values[dayKey(new Date(2026, 11, 23 - back))] = 20000;
    const health = store(values);
    await applyHealthData([habit({ health_since: null, health_checked_days: [key(23)] })], [], now, health);
    expect(health.added).toHaveLength(60);
    expect(health.saved[0].health_checked_days).toHaveLength(30);
    expect(health.saved[0].health_checked_days).toContain(key(23));
  });

  it("settles a day already checked off by hand without adding another", async () => {
    const checkins: HabitCheckin[] = [{ id: "c", habit_id: "walk", completed_at: new Date(2026, 11, 23, 9).toISOString() }];
    const health = store({ [key(23)]: 11000 });
    expect(await applyHealthData([habit({ health_since: IMPORTED })], checkins, now, health)).toBe(false);
    expect(health.added).toEqual([]);
    expect(health.saved).toEqual([{ health_checked_days: [key(23)] }]);
  });

  it("leaves an unchecked day alone once it has been counted", async () => {
    const health = store({ [key(23)]: 11000 });
    await applyHealthData([habit({ health_since: IMPORTED, health_checked_days: [key(23)] })], [], now, health);
    expect(health.added).toEqual([]);
  });

  it("does nothing when Health can't be read", async () => {
    const health = store(null);
    expect(await applyHealthData([habit()], [], now, health)).toBe(false);
    expect(health.saved).toEqual([]);
  });
});

describe("sleep", () => {
  const window = sleepWindow(new Date(2026, 11, 23));
  const span = (fromDay: number, fromHour: number, toDay: number, toHour: number) => ({
    start: new Date(2026, 11, fromDay, fromHour),
    end: new Date(2026, 11, toDay, toHour),
  });

  it("counts overlapping recordings once and only within the night", () => {
    expect(coveredHours([span(22, 23, 23, 5), span(23, 1, 23, 7)], window)).toBe(8);
    expect(coveredHours([span(22, 16, 22, 20), span(23, 19, 23, 21)], window)).toBe(2);
  });
});

describe("goals", () => {
  it("reads a typed goal within range", () => {
    expect(parseGoal("steps", "8,000")).toBe(8000);
    expect(parseGoal("sleep_hours", "7.5")).toBe(7.5);
    expect(parseGoal("sleep_hours", "40")).toBeNull();
    expect(parseGoal("strength_workout", "1")).toBeNull();
  });

  it("describes today, or an earlier day", () => {
    expect(readingLabel("steps", 4210.6, 10000)).toBe("4,210 of 10,000 steps today");
    expect(readingLabel("sleep_hours", 7.96, 8, false)).toBe("7.9 of 8 hours that day");
    expect(readingLabel("strength_workout", 0, null, false)).toBe("No strength workout that day");
  });

  it("makes a daily health habit once a day", () => {
    const draft = { title: "Walk", cadence: "daily" as const, target_count: 3, reminder_time: null, notes: null };
    expect(finalizeHabit({ ...draft, health_metric: "steps" }).target_count).toBe(1);
    expect(finalizeHabit(draft)).not.toHaveProperty("health_metric");
  });
});
