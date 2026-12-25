import { amountLabel, amountParts, countInTitle, countToOffer, habitAmount, withTitle } from "../habitAmount";
import { blankHabit } from "../habits";
import type { HabitDraft } from "../../types/habit";

const habit = (over: Partial<HabitDraft>): HabitDraft => ({ ...blankHabit(), ...over });

it("reads how many times a day from a name", () => {
  expect(countInTitle("Drink 8 glasses of water")).toBe(8);
  expect(countInTitle("Brush teeth 2 times a day")).toBe(2);
  for (const title of ["Drink water", "Sleep 8 hours", "Gym 3 times a week", "Read for 20 minutes", "Drink 1 cup of tea", "Drink 30 cups"]) {
    expect(countInTitle(title)).toBeNull();
  }
});

describe("withTitle", () => {
  it("follows the number in the name as it's typed", () => {
    const eight = withTitle(blankHabit(), "Drink 8 glasses");
    expect(eight.target_count).toBe(8);
    expect(withTitle(eight, "Drink 6 glasses").target_count).toBe(6);
    expect(withTitle(eight, "Drink water").target_count).toBe(1);
  });

  it("leaves a count that was set by hand, and other cadences", () => {
    expect(withTitle(habit({ target_count: 4 }), "Drink 8 glasses").target_count).toBe(4);
    expect(withTitle(habit({ cadence: "weekly" }), "Drink 8 glasses").target_count).toBe(1);
  });
});

it("offers a count only to a habit checked off once a day", () => {
  expect(countToOffer(habit({ title: "Drink 8 glasses of water" }))).toBe(8);
  expect(countToOffer(habit({ title: "Drink 8 glasses of water", target_count: 8 }))).toBeNull();
  expect(countToOffer(habit({ title: "Journal" }))).toBeNull();
});

describe("habitAmount", () => {
  const steps = habit({ title: "Walk", health_metric: "steps", health_goal: 10000 });

  it("shows what Health has against the goal", () => {
    const amount = habitAmount(steps, false, 4210.7)!;
    expect(amount).toEqual({ done: 4210, target: 10000, unit: "steps" });
    expect(amountParts(amount)).toEqual(["4,210", "/10,000"]);
    expect(amountLabel(amount)).toBe("4,210 of 10,000 steps");
    expect(habitAmount(habit({ health_metric: "sleep_hours", health_goal: 8 }), false, 7.96)).toMatchObject({ done: 7.9, target: 8 });
  });

  it("is none, then all, without a reading", () => {
    for (const title of ["Walk 10,000 steps", "Walk 10000 steps", "10k steps"]) {
      expect(habitAmount(habit({ title }), false, null)).toEqual({ done: 0, target: 10000, unit: "steps" });
      expect(habitAmount(habit({ title }), true, null)).toMatchObject({ done: 10000 });
    }
  });

  it("isn't for habits counted in check-ins", () => {
    expect(habitAmount(habit({ title: "Drink 8 glasses", target_count: 8 }), false, null)).toBeNull();
    expect(habitAmount({ ...steps, cadence: "weekly", target_count: 3 }, false, 4000)).toBeNull();
    expect(habitAmount(habit({ health_metric: "strength_workout" }), false, 1)).toBeNull();
    expect(habitAmount(habit({ title: "Journal" }), false, null)).toBeNull();
  });
});
