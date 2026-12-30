import { refreshLeavingNotification, updateDepartureForTask } from "../scheduleDeparture";
import { cancelNotification, scheduleLeavingNotification } from "../notifications";
import type { TaskRow } from "../../types/task";

// The row the fake database holds; applyPatch's update().eq().select().single()
// chain returns it merged with whatever was written.
let mockStored: TaskRow;

jest.mock("../supabase", () => ({
  supabase: {
    from: () => ({
      // No saved places.
      select: async () => ({ data: [], error: null }),
      update: (patch: Record<string, unknown>) => ({
        eq: () => ({
          select: () => ({
            single: async () => {
              mockStored = { ...mockStored, ...patch } as TaskRow;
              return { data: mockStored, error: null };
            },
          }),
        }),
      }),
    }),
  },
}));

const mockGeocode = jest.fn();
const mockRoute = jest.fn();
jest.mock("../geocoding", () => ({ geocodeLocation: (...args: unknown[]) => mockGeocode(...args) }));
jest.mock("../travelTime", () => ({ selectTravelRoute: (...args: unknown[]) => mockRoute(...args) }));
jest.mock("../locationPermission", () => ({ reverseGeocodeLabel: jest.fn().mockResolvedValue("Home St") }));
const mockSyncDue = jest.fn(async (t: unknown) => t);
jest.mock("../syncDueNotification", () => ({ syncDueNotification: (t: unknown) => mockSyncDue(t) }));
jest.mock("../notifications", () => ({
  cancelNotification: jest.fn().mockResolvedValue(undefined),
  scheduleLeavingNotification: jest.fn().mockResolvedValue("notif-1"),
}));

const here = { latitude: 40.75, longitude: -73.98 };

function erroredTask(): TaskRow {
  return {
    id: "t1",
    title: "Dinner",
    location_raw_text: "Crown Shy",
    // Far enough in the future that the leave-by time is also in the future.
    datetime: new Date(Date.now() + 3 * 3600_000).toISOString(),
    latitude: null,
    longitude: null,
    resolved_address: null,
    departure_origin_label: null,
    travel_duration_minutes: null,
    travel_directions_summary: null,
    leaving_by: null,
    leaving_notification_id: null,
    leaving_by_error: true,
  } as unknown as TaskRow;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStored = erroredTask();
});

describe("updateDepartureForTask - retrying a task stuck on 'Unable to calculate'", () => {
  it("clears the error and sets leaving by once Google answers", async () => {
    mockGeocode.mockResolvedValue({ latitude: 40.7, longitude: -74.0, formattedAddress: "70 Pine St" });
    mockRoute.mockResolvedValue({ durationMinutes: 20, directionsSummary: "Take the 4" });

    const updated = await updateDepartureForTask(erroredTask(), here);

    expect(updated.leaving_by_error).toBe(false);
    expect(updated.leaving_by).not.toBeNull();
    expect(updated.travel_duration_minutes).toBe(20);
    expect(updated.leaving_notification_id).toBe("notif-1");
    expect(updated.resolved_address).toBe("70 Pine St");
  });

  it("stays flagged, keeping the resolved place, when the route still can't be found", async () => {
    mockGeocode.mockResolvedValue({ latitude: 40.7, longitude: -74.0, formattedAddress: "70 Pine St" });
    mockRoute.mockResolvedValue(null);

    const updated = await updateDepartureForTask(erroredTask(), here);

    expect(updated.leaving_by_error).toBe(true);
    expect(updated.leaving_by).toBeNull();
    expect(updated.latitude).toBe(40.7);
  });

  it("stays flagged when the place still can't be found", async () => {
    mockGeocode.mockResolvedValue(null);

    const updated = await updateDepartureForTask(erroredTask(), here);

    expect(updated.leaving_by_error).toBe(true);
    expect(updated.latitude).toBeNull();
    expect(mockRoute).not.toHaveBeenCalled();
  });
});


it("looks the route up by the mode the user chose", async () => {
  mockGeocode.mockResolvedValue({ latitude: 40.7, longitude: -74.0, formattedAddress: "70 Pine St" });
  mockRoute.mockResolvedValue({ durationMinutes: 12, directionsSummary: "12 mins drive" });

  await updateDepartureForTask({ ...erroredTask(), travel_mode: "driving" }, here);

  expect(mockRoute.mock.calls[0][3]).toBe("driving");
});

describe("updateDepartureForTask - Live Activity restart after rescheduling", () => {
  const STARTED = new Date(Date.now() - 10 * 60_000).toISOString();

  // A task whose Live Activity already started, with `leavingByMinutes` as its old leave-by time.
  function startedTask(eventInMinutes: number, oldLeavingByMinutes: number): TaskRow {
    return {
      ...erroredTask(),
      leaving_by_error: false,
      datetime: new Date(Date.now() + eventInMinutes * 60_000).toISOString(),
      leaving_by: new Date(Date.now() + oldLeavingByMinutes * 60_000).toISOString(),
      live_activity_started_at: STARTED,
    } as unknown as TaskRow;
  }

  beforeEach(() => {
    mockGeocode.mockResolvedValue({ latitude: 40.7, longitude: -74.0, formattedAddress: "70 Pine St" });
    mockRoute.mockResolvedValue({ durationMinutes: 20, directionsSummary: null });
  });

  it("clears the started stamp when the event is moved far later", async () => {
    // Event now 4h away (new leave-by ~3.5h out); the old leave-by was 5 minutes from now.
    const task = startedTask(240, 5);
    mockStored = task;

    const updated = await updateDepartureForTask(task, here);

    expect(updated.live_activity_started_at).toBeNull();
    expect(updated.leaving_by_error).toBe(false);
  });

  it("keeps the stamp for a small recalculation", async () => {
    // New leave-by = event - (20 + 8) min; make the old one 2 minutes different.
    const eventIn = 240;
    const task = startedTask(eventIn, eventIn - 28 + 2);
    mockStored = task;

    const updated = await updateDepartureForTask(task, here);

    expect(updated.live_activity_started_at).toBe(STARTED);
  });

  it("keeps the stamp when the new leave-by is already inside the server's window", async () => {
    // Event in 40 min -> leave-by ~12 min out, inside the 14-15 min start window.
    const task = startedTask(40, 90);
    mockStored = task;

    const updated = await updateDepartureForTask(task, here);

    expect(updated.live_activity_started_at).toBe(STARTED);
  });

  it("leaves a task that never had a Live Activity untouched", async () => {
    const task = { ...startedTask(240, 5), live_activity_started_at: null } as TaskRow;
    mockStored = task;

    const updated = await updateDepartureForTask(task, here);

    expect(updated.live_activity_started_at).toBeNull();
  });
});


describe("refreshLeavingNotification - new notes text, same time", () => {
  it("re-sends the existing leave-by reminder at the same time and saves the new id", async () => {
    const leavingBy = new Date(Date.now() + 2 * 3600_000);
    const task = {
      ...erroredTask(),
      leaving_by_error: false,
      leaving_by: leavingBy.toISOString(),
      leaving_notification_id: "old-id",
      notes: "Passport",
    } as unknown as TaskRow;
    mockStored = task;

    const updated = await refreshLeavingNotification(task);

    expect(cancelNotification).toHaveBeenCalledWith("old-id");
    expect(scheduleLeavingNotification).toHaveBeenCalledWith(task, leavingBy);
    expect(updated.leaving_notification_id).toBe("notif-1");
    // no travel lookup
    expect(mockGeocode).not.toHaveBeenCalled();
    expect(mockRoute).not.toHaveBeenCalled();
  });

  it("does nothing for a task without a leave-by time", async () => {
    const task = { ...erroredTask(), leaving_by: null } as unknown as TaskRow;
    expect(await refreshLeavingNotification(task)).toBe(task);
    expect(scheduleLeavingNotification).not.toHaveBeenCalled();
  });
});

describe("updateDepartureForTask - a background recheck", () => {
  const task = () =>
    ({
      ...erroredTask(),
      leaving_by_error: false,
      latitude: 40.7,
      longitude: -74,
      resolved_address: "70 Pine St",
      leaving_by: new Date(Date.now() + 2 * 3600_000).toISOString(),
      leaving_notification_id: "old-id",
    }) as unknown as TaskRow;

  it("keeps the time and its reminder when the route can't be fetched", async () => {
    mockRoute.mockResolvedValue(null);
    const before = task();
    expect(await updateDepartureForTask(before, here, { isRecheck: true })).toBe(before);
    expect(cancelNotification).not.toHaveBeenCalled();
  });

  it("keeps the place already found", async () => {
    mockRoute.mockResolvedValue({ durationMinutes: 20, directionsSummary: null });
    const updated = await updateDepartureForTask(task(), here, { isRecheck: true });
    expect(mockGeocode).not.toHaveBeenCalled();
    expect(updated.travel_duration_minutes).toBe(20);
    expect(updated.resolved_address).toBe("70 Pine St");
  });
});

describe("an event's start-time reminder", () => {
  const found = () => {
    mockGeocode.mockResolvedValue({ latitude: 40.7, longitude: -74.0, formattedAddress: "70 Pine St" });
    mockRoute.mockResolvedValue({ durationMinutes: 20, directionsSummary: "Take the 4" });
  };
  const event = (overrides = {}) => ({ ...erroredTask(), type: "event", ...overrides }) as TaskRow;

  it("is reconsidered when the event gets a time to leave", async () => {
    found();
    mockStored = event();
    await updateDepartureForTask(event(), here);
    expect(mockSyncDue).toHaveBeenCalledTimes(1);
  });

  it("comes back when the event loses it", async () => {
    mockStored = event({ location_raw_text: null, leaving_notification_id: "notif-1" });
    await updateDepartureForTask(mockStored, here);
    expect(mockSyncDue).toHaveBeenCalledTimes(1);
  });

  it("is left alone when the time to leave only moves, or for a task", async () => {
    found();
    mockStored = event({ leaving_notification_id: "notif-1" });
    await updateDepartureForTask(mockStored, here);
    mockStored = erroredTask();
    await updateDepartureForTask(erroredTask(), here);
    expect(mockSyncDue).not.toHaveBeenCalled();
  });
});
