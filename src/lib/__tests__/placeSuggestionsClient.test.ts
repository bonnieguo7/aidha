import { formatDistance, mergeLocationOptions } from "../placeSuggestions";

jest.mock("../supabase", () => ({ supabase: {} }));
jest.mock("../locationPermission", () => ({ getCurrentUserLocation: jest.fn() }));

describe("formatDistance", () => {
  it("uses miles in the US and kilometers elsewhere", () => {
    expect(formatDistance(965, "en-US")).toBe("0.6 mi");
    expect(formatDistance(40_000, "en-US")).toBe("25 mi");
    expect(formatDistance(640, "fr-FR")).toBe("640 m");
    expect(formatDistance(3_240, "de-DE")).toBe("3.2 km");
  });
});

describe("mergeLocationOptions", () => {
  it("lists nearby places first with distance and address, then usual places not already shown", () => {
    const options = mergeLocationOptions(
      [
        { name: "Moynihan Train Hall", address: "421 8th Ave", distanceMeters: 965 },
        { name: "Penn Station", address: null, distanceMeters: null },
      ],
      ["penn station", "Lifetime Wall Street"],
      "en-US"
    );
    expect(options).toEqual([
      { text: "Moynihan Train Hall", detail: "0.6 mi · 421 8th Ave" },
      { text: "Penn Station" },
      { text: "Lifetime Wall Street" },
    ]);
  });

  it("caps the list at six", () => {
    const recent = ["a", "b", "c", "d", "e"];
    const places = [1, 2, 3].map((n) => ({ name: `Place ${n}`, address: null, distanceMeters: n * 100 }));
    expect(mergeLocationOptions(places, recent, "en-US")).toHaveLength(6);
  });
});
