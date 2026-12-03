import { syncHabitReminders } from "../habitReminders";
import type { HabitRow } from "../../types/habit";

const mockScheduled: string[] = [];
const mockCancel = jest.fn();
let mockSettings: unknown = null;

jest.mock("expo-notifications", () => ({
  getAllScheduledNotificationsAsync: async () => [{ identifier: "habit:old" }, { identifier: "checkin:old" }, { identifier: "task-reminder" }],
  cancelScheduledNotificationAsync: (id: string) => mockCancel(id),
  scheduleNotificationAsync: async ({ identifier }: { identifier: string }) => mockScheduled.push(identifier),
  SchedulableTriggerInputTypes: { DATE: "date" },
}));
jest.mock("../morningCheckin", () => ({ fetchCheckinSettings: async () => mockSettings }));
jest.mock("../notifications", () => ({ hasNotificationPermission: async () => true }));
jest.mock("../habitsApi", () => ({ fetchHabits: jest.fn(), fetchHabitCheckins: jest.fn() }));
jest.mock("../supabase", () => ({ supabase: { from: () => ({ select: () => ({ eq: async () => ({ data: [], error: null }) }) }) } }));

const habit = { id: "h1", title: "Leetcode", cadence: "daily", target_count: 1, reminder_time: "21:00", archived_at: null } as HabitRow;
const settings = (check_ins: string, enabled = false) => ({ check_ins, enabled, send_time: "08:00", timezone: "America/New_York" });

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date("2026-12-03T09:00:00"));
  mockScheduled.length = 0;
  mockCancel.mockClear();
});
afterEach(() => jest.useRealTimers());

describe("syncHabitReminders", () => {
  it("schedules habit reminders when check-ins are off", async () => {
    mockSettings = settings("off");
    await syncHabitReminders([habit], []);
    expect(mockScheduled.length).toBeGreaterThan(0);
    expect(mockScheduled.every((id) => id.startsWith("habit:h1:"))).toBe(true);
  });

  it("replaces them with check-ins and the debrief when those are on", async () => {
    mockSettings = settings("normal", true);
    await syncHabitReminders([habit], []);
    expect(mockScheduled.some((id) => id.startsWith("checkin:"))).toBe(true);
    expect(mockScheduled.some((id) => id.startsWith("debrief:"))).toBe(true);
    expect(mockScheduled.some((id) => id.startsWith("habit:"))).toBe(false);
  });

  it("never cancels task reminders", async () => {
    mockSettings = settings("normal");
    await syncHabitReminders([habit], []);
    expect(mockCancel.mock.calls.map((c) => c[0]).sort()).toEqual(["checkin:old", "habit:old"]);
  });

  it("leaves things alone if the settings can't be read", async () => {
    mockSettings = null;
    await syncHabitReminders([habit], []);
    expect(mockCancel).not.toHaveBeenCalled();
    expect(mockScheduled).toEqual([]);
  });
});
