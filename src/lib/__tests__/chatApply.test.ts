import { applyChanges, describeChange, snapshotFrom } from "../chatChanges";
import type { HabitRow } from "../../types/habit";
import type { TaskRow } from "../../types/task";

const mockUpdate = jest.fn();
const mockAddCheckin = jest.fn();
jest.mock("../supabase", () => ({
  supabase: {
    from: () => ({
      update: (patch: unknown) => {
        mockUpdate(patch);
        return { eq: () => ({ select: () => ({ single: async () => ({ data: { id: "t-dinner", ...(patch as object) }, error: null }) }) }) };
      },
    }),
  },
}));
jest.mock("../completeTask", () => ({ completeTask: jest.fn(async () => ({ next: null, error: null, completed: true })) }));
jest.mock("../habitsApi", () => ({
  addCheckin: (...args: unknown[]) => mockAddCheckin(...args),
  fetchHabits: jest.fn(),
  fetchHabitCheckins: jest.fn(),
}));
jest.mock("../habitReminders", () => ({ refreshHabitReminders: jest.fn() }));
jest.mock("../syncDueNotification", () => ({ syncDueNotification: jest.fn(async (t: unknown) => t) }));
jest.mock("../scheduleDeparture", () => ({ updateDepartureForTask: jest.fn(async (t: unknown) => t) }));
jest.mock("../locationPermission", () => ({ getCurrentUserLocation: jest.fn().mockResolvedValue(null) }));

const NOW = new Date("2026-12-03T09:00:00");
const task = (id: string, title: string, when: string | null, type: "task" | "event" = "task") =>
  ({ id, title, type, datetime: when ? new Date(when).toISOString() : null, recurring_frequency: null }) as TaskRow;
const habit = { id: "h-room", title: "Clean my room", cadence: "daily", target_count: 1 } as HabitRow;

const snapshot = () =>
  snapshotFrom(
    [task("t-someday", "Someday", null), task("t-dinner", "Dinner", "2026-12-03T19:00:00", "event"), task("t-rent", "Pay rent", "2026-12-03T17:00:00")],
    [habit],
    [],
    NOW
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockAddCheckin.mockImplementation(async (habitId: string, at: Date) => ({
    data: { id: "c1", habit_id: habitId, completed_at: at.toISOString() },
    error: null,
  }));
});

describe("snapshotFrom", () => {
  it("lists dated items soonest first, undated last, without places or notes", () => {
    const { context } = snapshot();
    expect(context.items.map((i) => [i.ref, i.title, i.when])).toEqual([
      ["t1", "Pay rent", "2026-12-03T17:00"],
      ["t2", "Dinner", "2026-12-03T19:00"],
      ["t3", "Someday", null],
    ]);
    expect(Object.keys(context.items[0]).sort()).toEqual(["ref", "repeats", "title", "type", "when"]);
    expect(context.habits).toEqual([{ ref: "h1", title: "Clean my room", cadence: "daily", done: 0, target: 1 }]);
  });
});

describe("describeChange", () => {
  it("says what will happen", () => {
    const snap = snapshot();
    expect(describeChange({ action: "reschedule", ref: "t2", datetime: "2026-12-03T20:00:00" }, snap, NOW)?.detail).toMatch(
      /today at 7:00.*→ today at 8:00/
    );
    expect(describeChange({ action: "check_in", ref: "h1", date: "2026-12-02" }, snap, NOW)?.detail).toBe("For yesterday");
    expect(describeChange({ action: "complete", ref: "t9" }, snap, NOW)).toBeNull();
  });
});

describe("applyChanges", () => {
  it("completes, checks off and moves, reporting each", async () => {
    const result = await applyChanges(
      [
        { action: "complete", ref: "t1" },
        { action: "check_in", ref: "h1", date: "2026-12-03" },
        { action: "reschedule", ref: "t2", datetime: "2026-12-04T20:00:00" },
      ],
      snapshot(),
      NOW
    );
    expect(result.done).toEqual([
      "Marked Pay rent done",
      "Checked off Clean my room",
      expect.stringMatching(/^Moved Dinner to tomorrow at 8:00/),
    ]);
    expect(result.completedTasks.map((t) => t.id)).toEqual(["t-rent"]);
    expect(result.checkins[0]).toMatchObject({ today: true, progress: { met: true } });
    expect(mockUpdate).toHaveBeenCalledWith({
      datetime: new Date("2026-12-04T20:00:00").toISOString(),
      date_certainty: "exact",
      requires_downtime: false,
    });
  });

  it("doesn't check a habit off twice", async () => {
    const result = await applyChanges(
      [
        { action: "check_in", ref: "h1", date: "2026-12-02" },
        { action: "check_in", ref: "h1", date: "2026-12-02" },
      ],
      snapshot(),
      NOW
    );
    expect(mockAddCheckin).toHaveBeenCalledTimes(1);
    expect(result.done[1]).toBe("Clean my room was already checked off");
  });

  it("reports a failure and carries on", async () => {
    mockAddCheckin.mockResolvedValue({ data: null, error: "boom" });
    const result = await applyChanges(
      [
        { action: "check_in", ref: "h1", date: "2026-12-03" },
        { action: "complete", ref: "t1" },
      ],
      snapshot(),
      NOW
    );
    expect(result.failed).toEqual(["Couldn't check off Clean my room"]);
    expect(result.done).toEqual(["Marked Pay rent done"]);
  });
});
