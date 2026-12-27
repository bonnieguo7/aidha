import { reminderChoices } from "../reminderChoices";

const labels = (now: Date, startsAt: Date | null) =>
  reminderChoices(now, startsAt ? startsAt.toISOString() : null).map((c) => c.label);

describe("reminderChoices", () => {
  const morning = new Date(2026, 11, 26, 10);

  it("offers tonight, tomorrow and the day before the event", () => {
    expect(labels(morning, new Date(2027, 0, 15, 12))).toEqual(["Tonight", "Tomorrow morning", "Day before the event"]);
    expect(reminderChoices(morning, new Date(2027, 0, 15, 12).toISOString())[2].at).toEqual(new Date(2027, 0, 14, 9));
  });

  it("drops times that have gone", () => {
    expect(labels(new Date(2026, 11, 26, 21), null)).toEqual(["Tomorrow morning"]);
    expect(labels(morning, new Date(2026, 11, 26, 18))).toEqual(["Tonight", "Tomorrow morning"]);
  });

  it("doesn't offer the same time twice", () => {
    expect(labels(morning, new Date(2026, 11, 28, 12))).toEqual(["Tonight", "Tomorrow morning"]);
  });
});
