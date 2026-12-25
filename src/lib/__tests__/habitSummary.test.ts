import { summarizeHabits } from "../habitSummary";
import type { HabitCadence } from "../../types/habit";

const habit = (title: string, over: { cadence?: HabitCadence; done?: number; target?: number } = {}) => {
  const { cadence = "daily", done = 0, target = 1 } = over;
  return { habit: { title, cadence }, progress: { done, target, met: done >= target, streak: 0 } };
};

it("counts daily habits done and names what's left", () => {
  expect(summarizeHabits([habit("Read", { done: 1 }), habit("Water", { done: 1, target: 3 }), habit("Stretch"), habit("Journal")])).toEqual([
    {
      cadence: "daily",
      done: 1,
      total: 4,
      headline: "1 of 4 done today",
      detail: "Still to go: Water (1/3), Stretch and 1 more",
    },
  ]);
});

it("counts the day, week and month apart, in that order", () => {
  const got = summarizeHabits([
    habit("Budget", { cadence: "monthly" }),
    habit("Gym", { cadence: "weekly", done: 2, target: 3 }),
    habit("Call mom", { cadence: "weekly", done: 1 }),
    habit("Read", { done: 1 }),
  ]);
  expect(got.map((s) => [s.headline, s.detail])).toEqual([
    ["All done today", "1 of 1 habit"],
    ["1 of 2 done this week", "Still to go: Gym (2/3)"],
    ["0 of 1 done this month", "Still to go: Budget"],
  ]);
});

it("leaves out a period with no habits", () => {
  expect(summarizeHabits([habit("Gym", { cadence: "weekly" })]).map((s) => s.cadence)).toEqual(["weekly"]);
  expect(summarizeHabits([])).toEqual([]);
});
