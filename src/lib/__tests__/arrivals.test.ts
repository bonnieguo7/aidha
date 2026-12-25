import type * as Arrivals from "../arrivals";
import type * as Geofences from "../geofences";

const mockStore = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => void mockStore.set(k, v),
  removeItem: async (k: string) => void mockStore.delete(k),
  multiRemove: async (ks: string[]) => ks.forEach((k) => mockStore.delete(k)),
}));

let mockTask: (body: unknown) => Promise<void>;
jest.mock("expo-task-manager", () => ({
  defineTask: (_name: string, task: typeof mockTask) => {
    mockTask = task;
  },
}));

type Region = { identifier: string; latitude: number; longitude: number };
const mockPhone = { regions: null as Region[] | null, always: true, lastKnown: null as null | object };
jest.mock("expo-location", () => ({
  GeofencingEventType: { Enter: 1, Exit: 2 },
  getLastKnownPositionAsync: async () => mockPhone.lastKnown,
  getBackgroundPermissionsAsync: async () => ({ granted: mockPhone.always }),
  hasStartedGeofencingAsync: async () => mockPhone.regions !== null,
  startGeofencingAsync: async (_: string, regions: Region[]) => {
    mockPhone.regions = regions;
  },
  stopGeofencingAsync: async () => {
    mockPhone.regions = null;
  },
}));

const mockNotify = jest.fn();
jest.mock("../notifications", () => ({ notifyArrived: async (r: { id: string }) => mockNotify(r.id) }));
jest.mock("../departureRecheck", () => ({ distanceMeters: () => 5000 }));
jest.mock("../locationPermission", () => ({}));
const mockGeocode = jest.fn();
jest.mock("../geocoding", () => ({ geocodeLocation: async (...args: unknown[]) => mockGeocode(...args) }));

// A small stand-in for the database that applies the filters it's given.
type Row = Record<string, unknown>;
const mockDb = { online: true, tasks: [] as Row[], saved_places: [] as Row[] };
jest.mock("../supabase", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: {} } }) },
    from: (table: "tasks" | "saved_places") => {
      let patch: Row | null = null;
      const tests: ((row: Row) => boolean)[] = [];
      const query = {
        select: () => query,
        order: () => query,
        update: (p: Row) => ((patch = p), query),
        eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), query),
        is: (k: string, v: unknown) => (tests.push((r) => r[k] === v), query),
        in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), query),
        then: (done: (result: object) => unknown) => {
          if (!mockDb.online) return Promise.resolve({ data: null, error: {} }).then(done);
          const rows = mockDb[table].filter((r) => tests.every((t) => t(r)));
          if (patch) rows.forEach((r) => Object.assign(r, patch));
          return Promise.resolve({ data: rows.map((r) => ({ ...r })), error: null }).then(done);
        },
      };
      return query;
    },
  },
}));

const arrivals: typeof Arrivals = require("../arrivals");
const geofences: typeof Geofences = require("../geofences");

const work = { latitude: 40.75, longitude: -74 };
const workId = arrivals.fenceIdFor(work);
const receipt = (more: Row = {}): Row => ({
  id: "receipt",
  title: "Print receipt",
  notes: null,
  location_raw_text: "work",
  location_place_type: "known_place",
  latitude: null,
  longitude: null,
  datetime: null,
  is_completed: false,
  remind_on_arrival: true,
  arrival_reminded_at: null,
  ...more,
});

const report = (eventType: 1 | 2, identifier = workId) =>
  mockTask({ data: { eventType, region: { identifier } }, error: null });
const arrive = () => report(1);
const leave = () => report(2);

beforeEach(async () => {
  Object.assign(mockPhone, { always: true, lastKnown: null });
  await arrivals.stopArrivals();
  mockStore.clear();
  Object.assign(mockPhone, { regions: null });
  Object.assign(mockDb, { online: true, tasks: [receipt()], saved_places: [{ name: "work", address: "1 Main St", ...work }] });
  jest.clearAllMocks();
  mockNotify.mockReturnValue(true);
});

it("reminds once, on arriving", async () => {
  await arrivals.syncArrivals();
  expect(mockPhone.regions).toMatchObject([{ identifier: workId, ...work }]);
  await leave(); // iOS saying they aren't there yet.
  await arrive();
  expect(mockNotify).toHaveBeenCalledWith("receipt");
  expect(mockDb.tasks[0].arrival_reminded_at).not.toBeNull();

  await leave();
  await arrive();
  await arrivals.syncArrivals();
  await leave();
  await arrive();
  expect(mockNotify).toHaveBeenCalledTimes(1);
  expect(mockPhone.regions).toBeNull();
});

it("waits for the next arrival when added while already there", async () => {
  await arrivals.syncArrivals();
  await arrive();
  expect(mockNotify).not.toHaveBeenCalled();
  await leave();
  await arrive();
  expect(mockNotify).toHaveBeenCalledTimes(1);
});

it("notices the first arrival even if iOS never said they were away", async () => {
  mockPhone.lastKnown = { coords: { latitude: 41, longitude: -74 } };
  await arrivals.syncArrivals();
  await arrive();
  expect(mockNotify).toHaveBeenCalledTimes(1);
});

it("works with no signal, still only once", async () => {
  await arrivals.syncArrivals();
  mockDb.online = false;
  await leave();
  await arrive();
  await leave();
  await arrive();
  expect(mockNotify).toHaveBeenCalledTimes(1);
  mockDb.online = true;
  await arrivals.syncArrivals();
  expect(mockDb.tasks[0].arrival_reminded_at).not.toBeNull();
  expect(mockPhone.regions).toBeNull();
});

it("says nothing about a task finished since", async () => {
  await arrivals.syncArrivals();
  await leave();
  mockDb.tasks[0].is_completed = true;
  await arrive();
  expect(mockNotify).not.toHaveBeenCalled();
});

it("waits for the day a task is for", async () => {
  const tomorrow = new Date(Date.now() + 24 * 3600_000).toISOString();
  mockDb.tasks = [receipt({ datetime: tomorrow })];
  await arrivals.syncArrivals();
  await leave();
  await arrive();
  expect(mockNotify).not.toHaveBeenCalled();
  expect(arrivals.isDueBy(tomorrow, new Date(tomorrow))).toBe(true);
  expect(mockDb.tasks[0].arrival_reminded_at).toBeNull();
});

it("tries again next time if notifications were off", async () => {
  await arrivals.syncArrivals();
  mockNotify.mockReturnValue(false);
  await leave();
  await arrive();
  expect(mockDb.tasks[0].arrival_reminded_at).toBeNull();
  mockNotify.mockReturnValue(true);
  await leave();
  await arrive();
  expect(mockDb.tasks[0].arrival_reminded_at).not.toBeNull();
});

it("can be switched on again after reminding", async () => {
  await arrivals.syncArrivals();
  await leave();
  await arrive();
  await arrivals.rearmArrival("receipt");
  mockDb.tasks[0].arrival_reminded_at = null;
  await arrivals.syncArrivals();
  await leave();
  await arrive();
  expect(mockNotify).toHaveBeenCalledTimes(2);
});

it("finds a named place once, shares circles, and skips places it can't know", async () => {
  mockGeocode.mockResolvedValue({ latitude: 40.8, longitude: -74.1, formattedAddress: "9 Oak St" });
  mockDb.tasks = [
    receipt(),
    receipt({ id: "b", location_raw_text: "My office" }),
    receipt({ id: "c", location_raw_text: "Crown Shy" }),
    receipt({ id: "d", location_raw_text: "the gym", location_place_type: "category" }),
  ];
  await arrivals.syncArrivals();
  await arrivals.syncArrivals();
  expect(mockPhone.regions).toHaveLength(2);
  expect(mockGeocode).toHaveBeenCalledTimes(1);
  expect(mockDb.tasks[2]).toMatchObject({ latitude: 40.8, resolved_address: "9 Oak St" });
  expect(await arrivals.isWatchingFor("b")).toBe(true);
  expect(await arrivals.isWatchingFor("d")).toBe(false);
});

it("watches a place the user named themselves", async () => {
  mockDb.saved_places.push({ name: "Gym", address: "5 Oak St", latitude: 40.9, longitude: -74 });
  mockDb.tasks = [receipt({ id: "g", location_raw_text: "the gym", location_place_type: "category" })];
  await arrivals.syncArrivals();
  expect(mockGeocode).not.toHaveBeenCalled();
  expect(mockPhone.regions).toMatchObject([{ latitude: 40.9 }]);
});

it("never looks up an unset work, or watches without Always access", async () => {
  mockDb.saved_places = [];
  await arrivals.syncArrivals();
  expect(mockGeocode).not.toHaveBeenCalled();
  expect(mockPhone.regions).toBeNull();
  mockDb.saved_places = [{ name: "work", address: "1 Main St", ...work }];
  mockPhone.always = false;
  await arrivals.syncArrivals();
  expect(mockPhone.regions).toBeNull();
  mockPhone.always = true;
  await arrivals.syncArrivals();
  expect(mockPhone.regions).toHaveLength(1);
});

it("keeps the arrival and leave-by circles up through each other's changes", async () => {
  const ids = () => mockPhone.regions?.map((r) => r.identifier);
  await arrivals.syncArrivals();
  await geofences.setOrigin({ latitude: 40.7, longitude: -74 });
  expect(ids()).toEqual(["origin", workId]);
  mockDb.tasks[0].is_completed = true;
  await arrivals.syncArrivals();
  expect(ids()).toEqual(["origin"]);
  mockDb.tasks[0].is_completed = false;
  await arrivals.syncArrivals();
  await geofences.setOrigin(null);
  expect(ids()).toEqual([workId]);
});

it("stays within the number of circles iOS allows", async () => {
  mockDb.tasks = Array.from({ length: 25 }, (_, i) =>
    receipt({ id: `t${i}`, location_raw_text: `Place ${i}`, latitude: 40 + i, longitude: -74 })
  );
  await arrivals.syncArrivals();
  await geofences.setOrigin(work);
  expect(mockPhone.regions).toHaveLength(20);
  expect(await arrivals.isWatchingFor("t24")).toBe(false);
});
