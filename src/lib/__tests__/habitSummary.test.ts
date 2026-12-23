import { summarizeToday } from "../habitSummary";

const habit = (title: string, over: { cadence?: "daily" | "weekly"; done?: number; target?: number; today?: boolean } = {}) => {
  const { cadence = "daily", done = 0, target = 1, today = done > 0 } = over;
  return { habit: { title, cadence }, progress: { done, target, met: done >= target, streak: 0 }, checkedInToday: today };
};

it("counts daily habits done and names what's left", () => {
  expect(summarizeToday([habit("Read", { done: 1 }), habit("Water", { done: 1, target: 3 }), habit("Stretch"), habit("Journal")])).toEqual({
    done: 1,
    total: 4,
    headline: "1 of 4 done today",
    detail: "Still to go: Water (1/3), Stretch and 1 more",
  });
});

it("counts a weekly habit only on a day it's checked in", () => {
  const read = habit("Read", { done: 1 });
  expect(summarizeToday([read, habit("Gym", { cadence: "weekly", done: 1, target: 3, today: true })])).toMatchObject({ done: 2, total: 2 });
  // Not owed today, so it neither holds the day back nor counts from earlier in the week.
  expect(summarizeToday([read, habit("Gym", { cadence: "weekly", done: 1, target: 3, today: false })])).toMatchObject({
    done: 1,
    total: 1,
    headline: "All done for today",
  });
  expect(summarizeToday([habit("Gym", { cadence: "weekly" })])).toMatchObject({ total: 0, headline: "Nothing due today" });
});
