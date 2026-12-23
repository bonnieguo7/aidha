const mockCancel = jest.fn(async (_id: string | null) => {});
const mockRefresh = jest.fn(async (t: unknown) => t);
const mockCalls: { table: string; op: string; value?: unknown }[] = [];
let mockInsert: { data: unknown; error: unknown } = { data: null, error: null };

jest.mock("../notifications", () => ({ cancelNotification: (id: string | null) => mockCancel(id) }));
jest.mock("../scheduleDeparture", () => ({ refreshLeavingNotification: (t: unknown) => mockRefresh(t) }));
jest.mock("../supabase", () => ({
  supabase: {
    from: (table: string) => ({
      insert: (value: unknown) => {
        mockCalls.push({ table, op: "insert", value });
        return { select: () => ({ single: async () => mockInsert }) };
      },
      update: (value: unknown) => {
        mockCalls.push({ table, op: "update", value });
        return { eq: async () => ({ error: null }) };
      },
      delete: () => {
        mockCalls.push({ table, op: "delete" });
        return { eq: async () => ({ error: null }) };
      },
    }),
  },
}));

import { departureFor, recordDeparture, undoDeparture } from "../departures";
import type { DepartureRow } from "../../types/departure";
import type { TaskRow } from "../../types/task";

const task = {
  id: "t1",
  title: "Class",
  datetime: "2026-12-22T14:30:00+00:00",
  leaving_by: "2026-12-22T14:00:00+00:00",
  leaving_notification_id: "note-1",
  live_activity_started_at: null,
} as TaskRow;
const saved = { id: "d1", task_id: "t1", event_at: "2026-12-22T14:30:00.000Z" } as DepartureRow;
const leftAt = new Date("2026-12-22T13:55:00Z");

beforeEach(() => {
  jest.clearAllMocks();
  mockCalls.length = 0;
  mockInsert = { data: saved, error: null };
});

it("saves the departure and calls off the reminder", async () => {
  expect(await recordDeparture(task, leftAt)).toEqual({ departure: saved, error: null });
  expect(mockCancel).toHaveBeenCalledWith("note-1");
  expect(mockCalls[1].value).toEqual({
    leaving_notification_id: null,
    live_activity_started_at: leftAt.toISOString(),
  });
});

it("keeps the reminder when saving fails", async () => {
  mockInsert = { data: null, error: { message: "offline" } };
  expect(await recordDeparture(task, leftAt)).toEqual({ departure: null, error: "offline" });
  expect(mockCancel).not.toHaveBeenCalled();
});

it("treats a second tap as already recorded", async () => {
  mockInsert = { data: null, error: { code: "23505", message: "duplicate" } };
  expect(await recordDeparture(task, leftAt)).toEqual({ departure: null, error: null });
});

it("puts the reminder back on undo", async () => {
  expect(await undoDeparture(saved, task)).toBeNull();
  expect(mockCalls.map((c) => c.op)).toEqual(["delete", "update"]);
  expect(mockRefresh).toHaveBeenCalledWith({ ...task, leaving_notification_id: null });
});

it("matches a departure only while the task keeps its time", () => {
  expect(departureFor(task, [saved])).toBe(saved);
  expect(departureFor({ ...task, datetime: "2026-12-23T14:30:00Z" }, [saved])).toBeNull();
});
