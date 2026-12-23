import { computeSnoozedDatetime, snoozeChoices, snoozeTask } from "../snoozeTask";
import type { TaskRow } from "../../types/task";

const mockUpdate = jest.fn();
jest.mock("../supabase", () => ({
  supabase: {
    from: () => ({
      update: (patch: object) => {
        mockUpdate(patch);
        return { eq: () => ({ select: () => ({ single: async () => ({ data: patch, error: null }) }) }) };
      },
    }),
  },
}));
jest.mock("../syncDueNotification", () => ({ syncDueNotification: jest.fn(async (t: unknown) => t) }));
jest.mock("../locationPermission", () => ({ getCurrentUserLocation: jest.fn() }));
jest.mock("../scheduleDeparture", () => ({ updateDepartureForTask: jest.fn() }));

const now = new Date(2026, 11, 22, 20, 0);
const task = (due: Date | null, recurring: TaskRow["recurring_frequency"] = null) =>
  ({ datetime: due?.toISOString() ?? null, recurring_frequency: recurring }) as TaskRow;

describe("computeSnoozedDatetime", () => {
  it("moves a task days overdue into the future, not just past its old date", () => {
    const overdue = task(new Date(2026, 11, 19, 17, 0));
    expect(computeSnoozedDatetime(overdue, "1h", now)).toEqual(new Date(2026, 11, 22, 21, 0));
    expect(computeSnoozedDatetime(overdue, "tomorrow", now)).toEqual(new Date(2026, 11, 23, 17, 0));
    expect(computeSnoozedDatetime(overdue, "next_week", now)).toEqual(new Date(2026, 11, 29, 17, 0));
  });

  it("counts from the due time when that's still ahead", () => {
    const later = task(new Date(2026, 11, 22, 22, 30));
    expect(computeSnoozedDatetime(later, "1h", now)).toEqual(new Date(2026, 11, 22, 23, 30));
    expect(computeSnoozedDatetime(later, "tomorrow", now)).toEqual(new Date(2026, 11, 23, 22, 30));
  });

  it("gives an undated task 9am", () => {
    expect(computeSnoozedDatetime(task(null), "tomorrow", now)).toEqual(new Date(2026, 11, 23, 9, 0));
  });
});

describe("snoozeChoices", () => {
  it("leaves out 1 hour for a repeating task, which would shift every repeat", () => {
    const due = new Date(2026, 11, 21, 8, 0);
    expect(snoozeChoices(task(due), now).map((c) => c.option)).toEqual(["1h", "tomorrow", "next_week"]);
    expect(snoozeChoices(task(due, "daily"), now).map((c) => c.option)).toEqual(["tomorrow", "next_week"]);
  });
});

it("saves whatever time it's given, for a custom snooze", async () => {
  const until = new Date(2027, 0, 4, 14, 45);
  expect((await snoozeTask(task(now), until)).error).toBeNull();
  expect(mockUpdate).toHaveBeenCalledWith({ datetime: until.toISOString(), date_certainty: "exact" });
});
