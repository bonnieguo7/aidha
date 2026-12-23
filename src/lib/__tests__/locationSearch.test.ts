import { isSearchable, matchingRecent, toPlaceRows } from "../locationSearch";

jest.mock("../supabase", () => ({ supabase: {} }));
jest.mock("../locationPermission", () => ({ getCurrentUserLocation: jest.fn() }));

describe("isSearchable", () => {
  it("looks up named places and addresses", () => {
    expect(isSearchable("Umeko")).toBe(true);
    expect(isSearchable("12 Main St")).toBe(true);
  });

  it("leaves a single letter and personal places alone", () => {
    expect(isSearchable("u")).toBe(false);
    expect(isSearchable("home")).toBe(false);
    expect(isSearchable("mom's")).toBe(false);
  });
});

describe("toPlaceRows", () => {
  const place = { name: "UMEKO SUSHI", address: "12 Main St, Queens", distanceMeters: 1609 };

  it("shows how far each is and saves name with address, once each", () => {
    expect(toPlaceRows([place, place], "en-US")).toEqual([
      { name: "Umeko Sushi", label: "Umeko Sushi, 12 Main St, Queens", detail: "1.0 mi · 12 Main St, Queens" },
    ]);
  });
});

describe("matchingRecent", () => {
  const recent = ["Barry's", "Penn Station"];

  it("shows every usual place until something new is typed", () => {
    expect(matchingRecent("", recent, "")).toEqual(recent);
    expect(matchingRecent("Umeko", recent, "Umeko")).toEqual(recent);
  });

  it("narrows to what was typed", () => {
    expect(matchingRecent("penn", recent, "Umeko")).toEqual(["Penn Station"]);
  });
});
