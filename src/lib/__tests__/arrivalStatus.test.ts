import { arrivalStatus } from "../arrivalStatus";
import { wantsLeavingBy } from "../leavingBy";
import { isFindable, savedPlaceName } from "../savedPlaces";

jest.mock("../supabase", () => ({}));
jest.mock("../locationPermission", () => ({}));

const work = { name: "work" as const, address: "1 Main St", latitude: 1, longitude: 2 };
const base = { isOn: true, isAvailable: true, text: "work", placeType: null, places: { work }, hasAccess: true };
const kind = (more: object) => arrivalStatus({ ...base, ...more }).kind;

it("knows the user's own places by their usual names", () => {
  expect(["Work", "my office", "at work"].map(savedPlaceName)).toEqual(["work", "work", "work"]);
  expect(["home", "my apartment", "the house"].map(savedPlaceName)).toEqual(["home", "home", "home"]);
  expect(["WeWork", "Home Depot", "mom's house", "constructor", null].map(savedPlaceName)).toEqual([null, null, null, null, null]);
});

it("knows which places a map can find", () => {
  expect(isFindable("post office on Main St", "known_place")).toBe(true);
  expect(isFindable("the gym", "category")).toBe(false);
  expect(isFindable("mom's house", "known_place")).toBe(false);
});

it("says what's still missing", () => {
  expect(kind({})).toBe("ready");
  expect(kind({ isOn: false })).toBe("off");
  expect(kind({ isAvailable: false })).toBe("unavailable");
  expect(kind({ places: {} })).toBe("setPlace");
  expect(kind({ places: null })).toBe("unknownPlace");
  expect(kind({ text: "the gym", placeType: "category" })).toBe("choosePlace");
  expect(kind({ hasAccess: false })).toBe("needsAccess");
  expect(kind({ isWatching: null })).toBe("checking");
  expect(kind({ isWatching: false })).toBe("notSetUp");
  expect(kind({ remindedAt: "2026-12-24T09:00:00Z" })).toBe("shown");
});

it("gives no leave-by time to a task done on arriving, but still does to an event", () => {
  const there = { location_raw_text: "work", datetime: "2026-12-24T09:00:00Z", remind_on_arrival: true };
  expect(wantsLeavingBy({ ...there, type: "task" })).toBe(false);
  expect(wantsLeavingBy({ ...there, type: "event" })).toBe(true);
  expect(wantsLeavingBy({ ...there, type: "task", remind_on_arrival: false })).toBe(true);
});
