import { isLikelyMatch, placeLabel, shouldResolvePlace, tidyName, toMatches, withPlace } from "../resolvePlace";
import { createBlankTask } from "../manualTask";

jest.mock("../supabase", () => ({ supabase: {} }));
jest.mock("../locationPermission", () => ({ getCurrentUserLocation: jest.fn() }));

const loc = (raw_text: string, place_type: "known_place" | "category" | "specific_address" = "known_place") => ({ raw_text, place_type });

describe("shouldResolvePlace", () => {
  it("looks up named places and addresses, not personal or generic ones", () => {
    expect(shouldResolvePlace(loc("Mellow nails in douglaston"))).toBe(true);
    expect(shouldResolvePlace(loc("123 Main St", "specific_address"))).toBe(true);
    expect(shouldResolvePlace(loc("work", "category"))).toBe(false);
    expect(shouldResolvePlace(loc("friend's place"))).toBe(false);
    expect(shouldResolvePlace(loc("my dentist"))).toBe(false);
    expect(shouldResolvePlace(null)).toBe(false);
  });
});

describe("isLikelyMatch", () => {
  const douglaston = "242-02 61st Ave, Douglaston";
  it("accepts the named place", () => {
    expect(isLikelyMatch("Mellow nails in douglaston", { name: "Mellow Nails & Spa", address: douglaston })).toBe(true);
    expect(isLikelyMatch("Umeko", { name: "Umeko Sushi", address: null })).toBe(true);
    expect(isLikelyMatch("The Dead Rabbit", { name: "The Dead Rabbit", address: null })).toBe(true);
    expect(isLikelyMatch("Penn Station", { name: "New York Penn Station", address: null })).toBe(true);
    expect(isLikelyMatch("Barry's Wall Street", { name: "Barry's", address: "1 Wall St" })).toBe(true);
  });

  it("rejects a different business that's merely similar or nearby", () => {
    expect(isLikelyMatch("Mellow nails in douglaston", { name: "Rose Nails", address: douglaston })).toBe(false);
    expect(isLikelyMatch("Umeko", { name: "Sushi House", address: null })).toBe(false);
  });
});

describe("placeLabel", () => {
  it("writes the name with its address, without the zip or country", () => {
    expect(placeLabel("Mellow Nails", "242-02 61st Ave, Douglaston, NY 11362, USA")).toBe(
      "Mellow Nails, 242-02 61st Ave, Douglaston, NY"
    );
    expect(placeLabel("123 Main St", "123 Main St, Flushing")).toBe("123 Main St, Flushing");
    expect(placeLabel("Central Park", null)).toBe("Central Park");
  });
});

describe("toMatches / withPlace", () => {
  it("keeps only likely matches, in the order given, and applies the chosen one", () => {
    const matches = toMatches("Mellow nails in douglaston", [
      { name: "Mellow Nails", address: "242-02 61st Ave, Douglaston", distanceMeters: 900, latitude: 40.75, longitude: -73.73 },
      { name: "Rose Nails", address: "Douglaston", distanceMeters: 100, latitude: 40.7, longitude: -73.7 },
    ]);
    expect(matches.map((m) => m.name)).toEqual(["Mellow Nails"]);
    const task = { ...createBlankTask(), location: loc("Mellow nails in douglaston") };
    expect(withPlace(task, matches[0]).location).toEqual({
      raw_text: "Mellow Nails, 242-02 61st Ave, Douglaston",
      place_type: "specific_address",
    });
    expect(withPlace(task, null)).toBe(task);
  });
});

describe("real search results", () => {
  const match = (query: string, name: string, address: string) =>
    toMatches(query, [{ name, address, distanceMeters: 1, latitude: 1, longitude: 1 }])[0]?.label ?? null;

  it("takes the right ones and leaves the wrong ones", () => {
    expect(match("Mellow nails in douglaston", "MELLOW NAILS & SPA", "44-31 Douglaston Pkwy, Douglaston")).toBe(
      "Mellow Nails & Spa, 44-31 Douglaston Pkwy, Douglaston"
    );
    expect(match("Crown Shy", "Crown Shy", "60 Wall Street, 70 Pine St, New York")).toMatch(/^Crown Shy, /);
    // A different street number is not the address that was typed.
    expect(match("123 Main St Flushing", "1-23 Main St", "1-23 Main St, Queens")).toBeNull();
    expect(match("zzqx nail salon blah", "Z&Z Nail Spa", "234 W 238th St, Bronx")).toBeNull();
  });

  it("tidies shouted names but leaves initials alone", () => {
    expect(tidyName("MELLOW NAILS & SPA")).toBe("Mellow Nails & Spa");
    expect(tidyName("AMC")).toBe("AMC");
    expect(tidyName("Crown Shy")).toBe("Crown Shy");
  });
});
