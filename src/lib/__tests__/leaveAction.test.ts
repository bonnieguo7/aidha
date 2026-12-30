import { handleLeaveAction, sendPendingDepartures } from "../leaveAction";

const mockStore = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => void mockStore.set(key, value),
}));
jest.mock("expo-notifications", () => ({ clearLastNotificationResponse: jest.fn() }));
jest.mock("../notifications", () => ({ LEAVING_CATEGORY: "leaving" }));

const mockFind = jest.fn();
jest.mock("../supabase", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mockFind() }) }) }) },
}));
const mockRecord = jest.fn();
jest.mock("../departures", () => ({ recordDeparture: (...args: unknown[]) => mockRecord(...args) }));
const mockDismiss = jest.fn();
jest.mock("../liveActivity", () => ({ dismissDepartureCard: (...args: unknown[]) => mockDismiss(...args) }));

const task = { id: "t1", leaving_by: "2026-12-29T12:00:00" };

function tap(actionIdentifier = "left") {
  return { actionIdentifier, notification: { request: { content: { data: { leaveTaskId: "t1" } } } } } as never;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.clear();
  mockFind.mockResolvedValue({ data: task, error: null });
  mockRecord.mockResolvedValue({ departure: {}, error: null });
});

it("records leaving and closes the card", async () => {
  await handleLeaveAction(tap());
  expect(mockRecord).toHaveBeenCalledWith(task, expect.any(Date));
  expect(mockDismiss).toHaveBeenCalledWith(task.leaving_by);
});

it("ignores a plain tap on the notification", async () => {
  await handleLeaveAction(tap("expo.modules.notifications.actions.DEFAULT"));
  expect(mockRecord).not.toHaveBeenCalled();
});

it("keeps the time of the tap and sends it later when it can't now", async () => {
  mockRecord.mockResolvedValueOnce({ departure: null, error: "offline" });
  const before = Date.now();
  await handleLeaveAction(tap());
  const after = Date.now();
  expect(mockDismiss).not.toHaveBeenCalled();

  await sendPendingDepartures();
  const leftAt = (mockRecord.mock.calls[1][1] as Date).getTime();
  expect(leftAt).toBeGreaterThanOrEqual(before);
  expect(leftAt).toBeLessThanOrEqual(after);

  await sendPendingDepartures();
  expect(mockRecord).toHaveBeenCalledTimes(2);
});
