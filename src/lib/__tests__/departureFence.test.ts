import type * as Fence from "../departureFence";

const mockStore = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => void mockStore.set(k, v),
  removeItem: async (k: string) => void mockStore.delete(k),
}));

let mockTask: (body: unknown) => Promise<void>;
jest.mock("expo-task-manager", () => ({
  defineTask: (_name: string, task: typeof mockTask) => {
    mockTask = task;
  },
}));

const mockState = { up: false, always: true, position: { latitude: 40.7, longitude: -74 } };
const mockStart = jest.fn();
jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  GeofencingEventType: { Enter: 1, Exit: 2 },
  getLastKnownPositionAsync: async () => ({ coords: mockState.position }),
  requestForegroundPermissionsAsync: async () => ({ granted: true }),
  requestBackgroundPermissionsAsync: async () => ({ granted: mockState.always }),
  getBackgroundPermissionsAsync: async () => ({ granted: mockState.always }),
  hasStartedGeofencingAsync: async () => mockState.up,
  startGeofencingAsync: async (...args: unknown[]) => {
    mockStart(...args);
    mockState.up = true;
  },
  stopGeofencingAsync: async () => {
    mockState.up = false;
  },
}));

const mockRecheck = jest.fn();
jest.mock("../departureRecheck", () => ({
  ...jest.requireActual("../departureRecheck"),
  recheckDepartures: async (...args: unknown[]) => mockRecheck(...args),
}));
jest.mock("../departures", () => ({}));
jest.mock("../scheduleDeparture", () => ({}));
jest.mock("../notifications", () => ({}));
jest.mock("../supabase", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: {} } }) } },
}));

const fence: typeof Fence = require("../departureFence");
const home = { latitude: 40.7, longitude: -74 };
const work = { latitude: 40.75, longitude: -74 };

beforeEach(async () => {
  mockStore.clear();
  Object.assign(mockState, { up: false, always: true, position: home });
  jest.clearAllMocks();
});

async function turnOn() {
  await fence.enableFence();
  await fence.syncFence(); // Waits for the one enableFence started.
}

it("does nothing until switched on", async () => {
  await fence.syncFence();
  expect(await fence.getFenceStatus()).toBe("off");
  expect(mockStart).not.toHaveBeenCalled();
});

it("puts up one fence when switched on, and leaves it while the user stays put", async () => {
  await turnOn();
  await fence.syncFence();
  expect(mockStart).toHaveBeenCalledTimes(1);
  expect(await fence.getFenceStatus()).toBe("on");
});

it("moves the fence and rechecks when the user leaves", async () => {
  await turnOn();
  jest.clearAllMocks();
  mockState.position = work;
  await mockTask({ data: { eventType: 2, region: { identifier: "origin" } }, error: null });
  expect(mockStart.mock.calls[0][1][0]).toMatchObject(work);
  expect(mockRecheck).toHaveBeenCalledWith(home, work);
});

it("ignores being reported inside the fence", async () => {
  await turnOn();
  jest.clearAllMocks();
  await mockTask({ data: { eventType: 1, region: { identifier: "origin" } }, error: null });
  expect(mockStart).not.toHaveBeenCalled();
  expect(mockRecheck).not.toHaveBeenCalled();
});

it("catches up on opening the app if a move was missed", async () => {
  await turnOn();
  jest.clearAllMocks();
  mockState.position = work;
  await fence.syncFence();
  expect(mockRecheck).toHaveBeenCalledWith(home, work);
});

it("waits for Always access, then starts by itself", async () => {
  mockState.always = false;
  expect(await fence.enableFence()).toBe("blocked");
  await fence.syncFence();
  expect(mockStart).not.toHaveBeenCalled();
  mockState.always = true;
  await fence.syncFence();
  expect(mockStart).toHaveBeenCalledTimes(1);
});

it("comes down on switching off, and on sign-out without losing the setting", async () => {
  await turnOn();
  await fence.pauseFence();
  expect(mockState.up).toBe(false);
  expect(await fence.getFenceStatus()).toBe("on");
  await fence.disableFence();
  expect(await fence.getFenceStatus()).toBe("off");
});
