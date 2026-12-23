import { selectTravelRoute } from "../travelTime";

const mockInvoke = jest.fn();
jest.mock("../supabase", () => ({ supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } } }));

const manhattan = { latitude: 40.75, longitude: -73.98 };
const elsewhere = { latitude: 41.5, longitude: -73.98 };
const at = new Date("2026-12-24T18:00:00Z");

// Minutes by mode; a mode left out has no route.
function routes(minutes: Record<string, number>) {
  mockInvoke.mockImplementation(async (_name: string, { body }: { body: { mode: string } }) => ({
    data: body.mode in minutes ? { found: true, duration_minutes: minutes[body.mode] } : { found: false },
    error: null,
  }));
}
const asked = () => mockInvoke.mock.calls.map(([, { body }]) => body.mode);

beforeEach(() => mockInvoke.mockReset());

it("recommends a short walk, else transit in Manhattan and driving elsewhere", async () => {
  routes({ walking: 12, transit: 9, driving: 5 });
  expect((await selectTravelRoute(manhattan, elsewhere, at))?.durationMinutes).toBe(12);
  routes({ walking: 50, transit: 21, driving: 15 });
  expect((await selectTravelRoute(manhattan, elsewhere, at, null))?.durationMinutes).toBe(21);
  expect((await selectTravelRoute(elsewhere, manhattan, at))?.durationMinutes).toBe(15);
});

it("uses only the chosen mode, even when another is recommended", async () => {
  routes({ walking: 12, transit: 9, driving: 5 });
  expect((await selectTravelRoute(manhattan, elsewhere, at, "driving"))?.durationMinutes).toBe(5);
  expect(asked()).toEqual(["driving"]);
});

it("has no answer, rather than another mode's, when the chosen one has no route", async () => {
  routes({ walking: 12 });
  expect(await selectTravelRoute(manhattan, elsewhere, at, "driving")).toBeNull();
});
