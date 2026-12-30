import { changedFields,
  cadenceLabel,
  checkinTimeFor,
  checkinsByDay,
  dayKey,
  monthGrid,
  finalizeHabit,
  isWorthCelebrating,
  habitProgress,
  latestCheckinThisPeriod,
  nextPeriodStart,
  periodStart,
  planHabitReminders,
  progressLabel,
  reminderBody,
  streakLabel,
  countedCheckins,
} from "../habits";

// Local wall-clock. Nov 26 2026 is a Thursday.
const at = (s: string) => new Date(s);
const iso = (s: string) => at(s).toISOString();
const NOW = at("2026-11-26T15:00:00");

const daily = { cadence: "daily" as const, target_count: 1 };
const weekly = { cadence: "weekly" as const, target_count: 1 };
const threeAWeek = { cadence: "weekly" as const, target_count: 3 };
const monthly = { cadence: "monthly" as const, target_count: 1 };

describe("periods", () => {
  it("starts a day at midnight, a week on Monday, a month on the 1st", () => {
    expect(periodStart("daily", NOW)).toEqual(at("2026-11-26T00:00:00"));
    expect(periodStart("weekly", NOW)).toEqual(at("2026-11-23T00:00:00"));
    expect(periodStart("monthly", NOW)).toEqual(at("2026-11-01T00:00:00"));
  });

  it("steps to the next period", () => {
    expect(nextPeriodStart("daily", at("2026-11-26T00:00:00"))).toEqual(at("2026-11-27T00:00:00"));
    expect(nextPeriodStart("weekly", at("2026-11-23T00:00:00"))).toEqual(at("2026-11-30T00:00:00"));
    expect(nextPeriodStart("monthly", at("2026-12-01T00:00:00"))).toEqual(at("2027-01-01T00:00:00"));
  });
});

describe("habitProgress", () => {
  it("counts this period's check-ins toward the goal", () => {
    const p = habitProgress(threeAWeek, [iso("2026-11-24T09:00:00"), iso("2026-11-26T08:00:00")], NOW);
    expect(p).toMatchObject({ done: 2, target: 3, met: false });
  });

  it("counts a daily streak including today once it's done", () => {
    const checkins = ["2026-11-26T08:00:00", "2026-11-25T21:00:00", "2026-11-24T07:00:00"].map(iso);
    expect(habitProgress(daily, checkins, NOW)).toMatchObject({ met: true, streak: 3 });
  });

  it("doesn't break the streak just because today isn't done yet", () => {
    const checkins = ["2026-11-25T21:00:00", "2026-11-24T07:00:00"].map(iso);
    expect(habitProgress(daily, checkins, NOW)).toMatchObject({ met: false, streak: 2 });
  });

  it("ends the streak at a missed period", () => {
    // Nothing on the 24th.
    const checkins = ["2026-11-26T08:00:00", "2026-11-25T21:00:00", "2026-11-23T07:00:00"].map(iso);
    expect(habitProgress(daily, checkins, NOW).streak).toBe(2);
  });

  it("needs the full goal in each period for a weekly streak", () => {
    const checkins = [
      // Last week: 3 - met.
      "2026-11-16T09:00:00", "2026-11-18T09:00:00", "2026-11-22T09:00:00",
      // The week before: only 2 - not met.
      "2026-11-10T09:00:00", "2026-11-12T09:00:00",
    ].map(iso);
    expect(habitProgress(threeAWeek, checkins, NOW)).toMatchObject({ done: 0, met: false, streak: 1 });
  });

  it("stops counting a streak at the edge of the loaded history", () => {
    const checkins = ["2026-11-26T08:00:00", "2026-11-25T08:00:00", "2026-11-24T08:00:00"].map(iso);
    expect(habitProgress(daily, checkins, NOW, at("2026-11-25T00:00:00")).streak).toBe(2);
  });

  it("caps done at the goal", () => {
    const checkins = ["2026-11-24T09:00:00", "2026-11-25T09:00:00"].map(iso);
    expect(habitProgress(weekly, checkins, NOW)).toMatchObject({ done: 1, met: true, streak: 1 });
  });
});

describe("labels", () => {
  it("describes the cadence", () => {
    expect(cadenceLabel("daily", 1)).toBe("Every day");
    expect(cadenceLabel("daily", 2)).toBe("Twice a day");
    expect(cadenceLabel("weekly", 1)).toBe("Once a week");
    expect(cadenceLabel("weekly", 3)).toBe("3× a week");
    expect(cadenceLabel("monthly", 1)).toBe("Once a month");
  });

  it("describes progress and streaks", () => {
    expect(progressLabel("weekly", { done: 1, target: 3, met: false, streak: 0 })).toBe("1 of 3 this week");
    expect(progressLabel("daily", { done: 1, target: 1, met: true, streak: 4 })).toBe("Done today");
    expect(streakLabel("daily", 1)).toBe("1 day");
    expect(streakLabel("weekly", 4)).toBe("4 weeks");
  });
});

describe("planHabitReminders", () => {
  const withTime = <T extends object>(h: T, reminder_time: string | null = "20:00") => ({ ...h, reminder_time });

  it("plans nothing without a reminder time", () => {
    expect(planHabitReminders(withTime(daily, null), [], NOW, 7)).toEqual([]);
  });

  it("reminds a daily habit every day it isn't done, starting today", () => {
    const dates = planHabitReminders(withTime(daily), [], NOW, 3).map((r) => r.date);
    expect(dates).toEqual([at("2026-11-26T20:00:00"), at("2026-11-27T20:00:00"), at("2026-11-28T20:00:00")]);
  });

  it("skips today once today's goal is met, and times already past", () => {
    const dates = planHabitReminders(withTime(daily), [iso("2026-11-26T08:00:00")], NOW, 2).map((r) => r.date);
    expect(dates).toEqual([at("2026-11-27T20:00:00")]);
    const morning = planHabitReminders(withTime(daily, "09:00"), [], NOW, 2).map((r) => r.date);
    expect(morning).toEqual([at("2026-11-27T09:00:00")]);
  });

  it("reminds a once-a-week habit on Saturday and Sunday", () => {
    const dates = planHabitReminders(withTime(weekly), [], NOW, 7).map((r) => r.date);
    expect(dates).toEqual([at("2026-11-28T20:00:00"), at("2026-11-29T20:00:00")]);
  });

  it("starts earlier for a bigger weekly goal, and not at all once it's met", () => {
    const dates = planHabitReminders(withTime(threeAWeek), [], NOW, 4).map((r) => r.date);
    // Thursday (4 days left incl. today) through Sunday.
    expect(dates).toEqual(["26", "27", "28", "29"].map((d) => at(`2026-11-${d}T20:00:00`)));

    const met = ["2026-11-23T09:00:00", "2026-11-24T09:00:00", "2026-11-25T09:00:00"].map(iso);
    expect(planHabitReminders(withTime(threeAWeek), met, NOW, 4)).toEqual([]);
  });

  it("reminds a monthly habit on the last two days of the month", () => {
    const dates = planHabitReminders(withTime(monthly), [], NOW, 7).map((r) => r.date);
    expect(dates).toEqual([at("2026-11-29T20:00:00"), at("2026-11-30T20:00:00")]);
  });

  it("writes a body that says what's left", () => {
    const [sat] = planHabitReminders(withTime(weekly), [], NOW, 7);
    expect(reminderBody("weekly", sat)).toBe("1 more this week - 2 days left");
    const [today] = planHabitReminders(withTime(daily), [], NOW, 1);
    expect(reminderBody("daily", today)).toBe("Still to do today");
  });
});

describe("finalizeHabit", () => {
  it("clamps the goal to the cadence and tidies text", () => {
    expect(
      finalizeHabit({ title: "  Gym ", cadence: "weekly", target_count: 9, reminder_time: "nope", notes: "  " })
    ).toEqual({ title: "Gym", cadence: "weekly", target_count: 7, reminder_time: null, notes: null });
  });
});

describe("latestCheckinThisPeriod", () => {
  const c = (id: string, when: string) => ({ id, habit_id: "h1", completed_at: iso(when) });

  it("picks the newest check-in in the current period, whatever the order", () => {
    const checkins = [c("mon", "2026-11-23T09:00:00"), c("thu", "2026-11-26T08:00:00"), c("tue", "2026-11-24T09:00:00")];
    expect(latestCheckinThisPeriod("weekly", checkins, NOW)?.id).toBe("thu");
  });

  it("never reaches back into an earlier period", () => {
    expect(latestCheckinThisPeriod("daily", [c("yesterday", "2026-11-25T21:00:00")], NOW)).toBeNull();
    expect(latestCheckinThisPeriod("weekly", [c("last week", "2026-11-22T21:00:00")], NOW)).toBeNull();
  });
});

describe("checking off earlier days", () => {
  it("groups check-ins by local day", () => {
    const byDay = checkinsByDay([
      { id: "a", habit_id: "h", completed_at: iso("2026-11-24T08:00:00") },
      { id: "b", habit_id: "h", completed_at: iso("2026-11-24T21:00:00") },
      { id: "c", habit_id: "h", completed_at: iso("2026-11-25T00:30:00") },
    ]);
    expect(byDay.get("2026-11-24")!.map((c) => c.id)).toEqual(["a", "b"]);
    expect(byDay.get("2026-11-25")!.map((c) => c.id)).toEqual(["c"]);
  });

  it("records today's check-in now, and an earlier day's at midday", () => {
    expect(checkinTimeFor(at("2026-11-26T00:00:00"), NOW)).toBe(NOW);
    expect(checkinTimeFor(at("2026-11-23T00:00:00"), NOW)).toEqual(at("2026-11-23T12:00:00"));
    expect(dayKey(checkinTimeFor(at("2026-11-23T00:00:00"), NOW))).toBe("2026-11-23");
  });

  it("counts a back-filled day toward the streak", () => {
    const checkins = [iso("2026-11-26T08:00:00"), iso("2026-11-24T21:00:00")];
    expect(habitProgress(daily, checkins, NOW).streak).toBe(1);
    const filled = [...checkins, checkinTimeFor(at("2026-11-25T00:00:00"), NOW).toISOString()];
    expect(habitProgress(daily, filled, NOW).streak).toBe(3);
  });

  it("lays a month out in Monday-first weeks", () => {
    // November 2026 starts on a Sunday and has 30 days.
    const weeks = monthGrid(at("2026-11-01T00:00:00"));
    expect(weeks).toHaveLength(6);
    expect(weeks[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(weeks[0][6]).toEqual(at("2026-11-01T00:00:00"));
    expect(weeks[5][0]).toEqual(at("2026-11-30T00:00:00"));
    expect(weeks[5].slice(1)).toEqual([null, null, null, null, null, null]);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });
});

describe("changedFields", () => {
  const before = { title: "Walk", cadence: "daily" as const, target_count: 1, reminder_time: null, notes: null };

  it("keeps only what differs, treating missing as empty", () => {
    expect(changedFields(before, { ...before, health_metric: null })).toEqual({});
    expect(changedFields(before, { ...before, title: "Walk more", reminder_time: "08:00" })).toEqual({
      title: "Walk more",
      reminder_time: "08:00",
    });
  });
});

it("celebrates a several-times-a-day habit only once it's done", () => {
  const at = (done: number, target: number) => ({ done, target, met: done >= target, streak: 0 });
  expect(isWorthCelebrating("daily", at(7, 8))).toBe(false);
  expect(isWorthCelebrating("daily", at(8, 8))).toBe(true);
  expect(isWorthCelebrating("daily", at(1, 1))).toBe(true);
  expect(isWorthCelebrating("weekly", at(1, 3))).toBe(true);
});

describe("countedCheckins", () => {
  const times = (checkins: Parameters<typeof countedCheckins>[0]) => countedCheckins(checkins).map((c) => c.completed_at);
  const water = { cadence: "daily" as const, target_count: 8 };
  const cups = (day: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({
      habit_id: "water",
      completed_at: new Date(2026, 11, day, 8 + i).toISOString(),
      habit: water,
    }));

  it("counts a day's cups once, when the last is in", () => {
    expect(times(cups(15, 7))).toEqual([]);
    expect(times(cups(15, 8))).toEqual([new Date(2026, 11, 15, 15).toISOString()]);
    expect(times(cups(15, 9))).toHaveLength(1);
  });

  it("counts each day on its own", () => {
    expect(times([...cups(14, 4), ...cups(15, 4)])).toEqual([]);
    expect(times([...cups(14, 8), ...cups(15, 8)])).toHaveLength(2);
  });

  it("counts every check-in of a weekly habit or a once-a-day one", () => {
    const gym = cups(15, 3).map((c) => ({ ...c, habit: { cadence: "weekly" as const, target_count: 3 } }));
    expect(times(gym)).toHaveLength(3);
    const tidy = cups(15, 1).map((c) => ({ ...c, habit: { cadence: "daily" as const, target_count: 1 } }));
    expect(times(tidy)).toHaveLength(1);
  });
});
