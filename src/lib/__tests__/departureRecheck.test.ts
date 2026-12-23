import { distanceMeters, isUnderway, recheckDepartures, tasksToRecheck } from "../departureRecheck";
import type { TaskRow } from "../../types/task";

let mockRows: TaskRow[] = [];
jest.mock("../supabase", () => {
  const query: Record<string, unknown> = {};
  for (const name of ["select", "eq", "not", "gt", "order"]) query[name] = () => query;
  query.limit = async () => ({ data: mockRows, error: null });
  return { supabase: { from: () => query } };
});
const mockUpdate = jest.fn();
jest.mock("../scheduleDeparture", () => ({ updateDepartureForTask: (...args: unknown[]) => mockUpdate(...args) }));
const mockNotify = jest.fn();
jest.mock("../notifications", () => ({ notifyLeaveNow: (...args: unknown[]) => mockNotify(...args) }));
const mockLeft = jest.fn();
jest.mock("../departures", () => ({
  fetchDeparturesFor: async () => [],
  departureFor: (...args: unknown[]) => mockLeft(...args),
}));

const home = { latitude: 40.7, longitude: -74 };
const venue = { latitude: 40.75, longitude: -74 };
const nearer = { latitude: 40.71, longitude: -74 };
const farther = { latitude: 40.69, longitude: -74 };
const inMinutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

function task(id: string, startsIn: number, leaveIn: number | null, overrides: Partial<TaskRow> = {}): TaskRow {
  return {
    id,
    is_completed: false,
    location_raw_text: "Venue",
    ...venue,
    datetime: inMinutes(startsIn),
    leaving_by: leaveIn === null ? null : inMinutes(leaveIn),
    ...overrides,
  } as unknown as TaskRow;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLeft.mockReturnValue(null);
  mockUpdate.mockImplementation(async (t: TaskRow) => ({ ...t }));
});

it("measures distance", () => {
  expect(distanceMeters(home, home)).toBe(0);
  expect(distanceMeters(home, venue)).toBeCloseTo(5560, -2);
});

describe("tasksToRecheck", () => {
  const ids = (tasks: TaskRow[]) => tasksToRecheck(tasks, new Date()).map((t) => t.id);

  it("takes the soonest three within a day", () => {
    expect(ids([task("d", 400, 1), task("b", 200, 1), task("a", 100, 1), task("c", 300, 1)])).toEqual(["a", "b", "c"]);
  });

  it("keeps the next one however far off, but not those after it", () => {
    expect(ids([task("later", 6000, 1), task("next", 5000, 1)])).toEqual(["next"]);
  });

  it("skips past, finished, undated and placeless ones", () => {
    expect(
      ids([
        task("past", -5, 1),
        task("done", 60, 1, { is_completed: true }),
        task("undated", 60, 1, { datetime: null }),
        task("placeless", 60, 1, { location_raw_text: null }),
      ])
    ).toEqual([]);
  });
});

describe("isUnderway", () => {
  const now = () => new Date();

  it("is true near the time to leave when getting closer, false when moving away", () => {
    expect(isUnderway(task("a", 60, 20), home, nearer, now())).toBe(true);
    expect(isUnderway(task("a", 60, 20), home, farther, now())).toBe(false);
  });

  it("is false long before the time to leave, even when getting closer", () => {
    expect(isUnderway(task("a", 600, 500), home, nearer, now())).toBe(false);
  });

  it("is true once the reminder has gone out", () => {
    expect(isUnderway(task("a", 30, -1), home, farther, now())).toBe(true);
  });

  it("is false with no leave-by time or no earlier position", () => {
    expect(isUnderway(task("a", 60, null), home, nearer, now())).toBe(false);
    expect(isUnderway(task("a", 60, 20), null, nearer, now())).toBe(false);
  });
});

describe("recheckDepartures", () => {
  it("recalculates from the new place, as a recheck", async () => {
    mockRows = [task("a", 600, 500)];
    await recheckDepartures(home, farther);
    expect(mockUpdate).toHaveBeenCalledWith(mockRows[0], farther, { isRecheck: true });
    expect(mockNotify).not.toHaveBeenCalled();
  });

  it("leaves one the user has already left for alone", async () => {
    mockRows = [task("a", 600, 500)];
    mockLeft.mockReturnValue({ id: "d" });
    await recheckDepartures(home, farther);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("says to leave now when the new time has already passed", async () => {
    mockRows = [task("a", 60, 20)];
    mockUpdate.mockImplementation(async (t: TaskRow) => ({ ...t, leaving_by: inMinutes(-5) }));
    await recheckDepartures(home, farther);
    expect(mockNotify).toHaveBeenCalledTimes(1);
  });

  it("says nothing when the recalculation failed", async () => {
    mockRows = [task("a", 60, 20)];
    mockUpdate.mockImplementation(async (t: TaskRow) => t);
    await recheckDepartures(home, farther);
    expect(mockNotify).not.toHaveBeenCalled();
  });
});
