import { undoCompleteTask } from "../completeTask";
import { cancelNotification } from "../notifications";
import { syncDueNotification } from "../syncDueNotification";
import type { TaskRow } from "../../types/task";

const mockDelete = jest.fn();
const mockUpdate = jest.fn();
const mockRestored = jest.fn();

jest.mock("../supabase", () => ({
  supabase: {
    from: () => ({
      delete: () => ({ eq: () => ({ eq: () => ({ select: mockDelete }) }) }),
      update: (patch: unknown) => {
        mockUpdate(patch);
        return { eq: () => ({ select: () => ({ single: mockRestored }) }) };
      },
    }),
  },
}));
jest.mock("../notifications", () => ({ cancelNotification: jest.fn().mockResolvedValue(undefined) }));
jest.mock("../syncDueNotification", () => ({ syncDueNotification: jest.fn(async (t: unknown) => t) }));
jest.mock("../locationPermission", () => ({ getCurrentUserLocation: jest.fn() }));
jest.mock("../scheduleDeparture", () => ({
  updateDepartureForTask: jest.fn(),
  refreshLeavingNotification: jest.fn(async (t: unknown) => t),
}));

const task = { id: "a" } as TaskRow;
const next = { id: "b" } as TaskRow;

beforeEach(() => {
  jest.clearAllMocks();
  mockRestored.mockResolvedValue({ data: task, error: null });
});

it("reopens the task and restores its reminder", async () => {
  expect(await undoCompleteTask(task, null)).toBeNull();
  expect(mockUpdate).toHaveBeenCalledWith({ is_completed: false, completed_at: null });
  expect(mockDelete).not.toHaveBeenCalled();
  expect(syncDueNotification).toHaveBeenCalledWith(task);
});

it("removes a repeating task's next occurrence and its latest reminders", async () => {
  mockDelete.mockResolvedValue({
    data: [{ id: "b", leaving_notification_id: "leave", datetime_notification_id: "recurring:b" }],
    error: null,
  });
  expect(await undoCompleteTask(task, next)).toBeNull();
  expect(cancelNotification).toHaveBeenCalledWith("leave");
  expect(cancelNotification).toHaveBeenCalledWith("recurring:b");
});

it("keeps the next occurrence if the task can't be reopened", async () => {
  mockRestored.mockResolvedValue({ data: null, error: { message: "offline" } });
  expect(await undoCompleteTask(task, next)).toBe("offline");
  expect(mockDelete).not.toHaveBeenCalled();
});
