import type { TaskRow } from "../../types/task";
import { updateDepartureForTask } from "../scheduleDeparture";

const mockWrites: object[] = [];
jest.mock("../supabase", () => ({
  supabase: {
    from: (table: string) =>
      table === "saved_places"
        ? { select: async () => ({ data: [{ name: "work", address: "1 Main St", latitude: 40.75, longitude: -74 }], error: null }) }
        : {
            update: (patch: object) => {
              mockWrites.push(patch);
              return { eq: () => ({ select: () => ({ single: async () => ({ data: patch, error: null }) }) }) };
            },
          },
  },
}));
const mockGeocode = jest.fn();
jest.mock("../geocoding", () => ({ geocodeLocation: (...args: unknown[]) => mockGeocode(...args) }));
jest.mock("../travelTime", () => ({ selectTravelRoute: async () => ({ durationMinutes: 20, directionsSummary: null }) }));
jest.mock("../locationPermission", () => ({ reverseGeocodeLabel: async () => "Home St" }));
jest.mock("../notifications", () => ({ cancelNotification: async () => {}, scheduleLeavingNotification: async () => "n" }));

const here = { latitude: 40.7, longitude: -74 };
const task = (more: Partial<TaskRow>) =>
  ({ id: "t", title: "T", location_raw_text: "work", datetime: "2030-01-01T09:00:00Z", latitude: 1, longitude: 2, ...more }) as TaskRow;

beforeEach(() => void mockWrites.splice(0));

it("travels to the saved Work rather than looking the word up", async () => {
  await updateDepartureForTask(task({ type: "event" }), here);
  expect(mockGeocode).not.toHaveBeenCalled();
  expect(mockWrites[0]).toMatchObject({ latitude: 40.75, resolved_address: "1 Main St", travel_duration_minutes: 20 });
});

it("drops an arrival task's leave-by time but remembers where it is", async () => {
  await updateDepartureForTask(task({ type: "task", remind_on_arrival: true }), here);
  expect(mockWrites[0]).toMatchObject({ latitude: 1, longitude: 2, leaving_by: null });
});
