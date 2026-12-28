import { arrivalStatus } from "../arrivalStatus";
import { wantsLeavingBy } from "../leavingBy";
import { builtInPlace, findSavedPlace, isFindable, newPlaceName, placeNamed, placeNameFrom } from "../savedPlaces";

jest.mock("../supabase", () => ({}));
jest.mock("../locationPermission", () => ({}));

const work = { name: "work" as const, address: "1 Main St", latitude: 1, longitude: 2 };
const base = { isOn: true, isAvailable: true, text: "work", placeType: null, places: [work], hasAccess: true };
const kind = (more: object) => arrivalStatus({ ...base, ...more }).kind;

it("knows home and work by their usual names", () => {
  expect(["Work", "my office", "at work"].map(builtInPlace)).toEqual(["work", "work", "work"]);
  expect(["home", "my apartment", "the house"].map(builtInPlace)).toEqual(["home", "home", "home"]);
  expect(["WeWork", "Home Depot", "mom's house", "constructor", ""].map(builtInPlace)).toEqual([null, null, null, null, null]);
});

it("finds a saved place however it's said", () => {
  const at = (name: string) => ({ ...work, name });
  const places = [work, at("Gym"), at("Mom's"), at("Yoga class")];
  const found = (text: string | null) => findSavedPlace(text, places)?.name ?? null;
  expect(["the gym", "my Gym", "gym"].map(found)).toEqual(["Gym", "Gym", "Gym"]);
  expect(["mom\u2019s house", "Moms", "my mom's place"].map(found)).toEqual(["Mom's", "Mom's", "Mom's"]);
  expect(["yoga class", "office", "home", "Gym on 5th Ave", "", null].map(found)).toEqual(["Yoga class", "work", null, null, null, null]);
  // Their own "Office" isn't the same as work.
  expect(findSavedPlace("the office", [work, at("Office")])?.name).toBe("Office");
});

it("names a new place from how it was said", () => {
  expect(["the gym", "mom's house", "my office", "at school"].map(placeNameFrom)).toEqual(["Gym", "Mom's house", "work", "School"]);
});

it("lets an apartment be somewhere other than home", () => {
  const at = (name: string) => ({ ...work, name });
  const home = at("home");
  expect(["my apartment", "Office", "Home", "at work"].map(newPlaceName)).toEqual(["Apartment", "Office", "home", "work"]);
  expect(placeNamed("Apartment", [home])).toBeNull();
  expect(placeNamed("home", [home])).toBe(home);
  // Once saved, it's the one meant. Until then it still means home.
  expect(findSavedPlace("my apartment", [home, at("Apartment")])?.name).toBe("Apartment");
  expect(findSavedPlace("my apartment", [home])?.name).toBe("home");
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
  expect(kind({ places: [] })).toBe("setPlace");
  expect(kind({ places: null })).toBe("unknownPlace");
  expect(kind({ text: "the gym", placeType: "category" })).toBe("setPlace");
  expect(kind({ text: "the gym", placeType: "category", places: [{ ...work, name: "Gym" }] })).toBe("ready");
  expect(kind({ text: "Crown Shy", places: null })).toBe("ready");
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
