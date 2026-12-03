import { distanceMeters, toPlaceSuggestions } from "../../../supabase/functions/_shared/placeSuggestions";

const here = { latitude: 40.7484, longitude: -73.9857 }; // Midtown Manhattan

describe("distanceMeters", () => {
  it("measures straight-line distance", () => {
    // Midtown to Moynihan Train Hall is a little under 1 km.
    const d = distanceMeters(here, { latitude: 40.7527, longitude: -73.9977 });
    expect(d).toBeGreaterThan(900);
    expect(d).toBeLessThan(1200);
  });
});

describe("toPlaceSuggestions", () => {
  const place = (name: string | undefined, latitude: number, longitude: number, address = "addr") => ({
    displayName: name === undefined ? undefined : { text: name },
    shortFormattedAddress: address,
    location: { latitude, longitude },
  });

  it("keeps named places, one per name, nearest first, up to the limit", () => {
    const suggestions = toPlaceSuggestions(
      [
        place("Newark Penn Station", 40.7347, -74.1644),
        place("Moynihan Train Hall", 40.7527, -73.9977),
        place(undefined, 40.75, -73.99),
        place("moynihan train hall", 40.7527, -73.9977),
        place("Penn Station", 40.7506, -73.9935),
        place("Secaucus Junction", 40.7612, -74.0757),
      ],
      here,
      3
    );
    expect(suggestions.map((s) => s.name)).toEqual(["Penn Station", "Moynihan Train Hall", "Secaucus Junction"]);
    expect(suggestions[0].address).toBe("addr");
    expect(typeof suggestions[0].distanceMeters).toBe("number");
  });

  it("puts places without a location last", () => {
    const suggestions = toPlaceSuggestions(
      [{ displayName: { text: "Somewhere" } }, place("Nearby", 40.749, -73.986)],
      here,
      5
    );
    expect(suggestions.map((s) => [s.name, s.distanceMeters === null])).toEqual([
      ["Nearby", false],
      ["Somewhere", true],
    ]);
  });

  it("shows one place once when it's listed under overlapping names nearby", () => {
    const suggestions = toPlaceSuggestions(
      [
        place("Penn Station", 40.7506, -73.9935),
        place("New York Penn Station", 40.7507, -73.9936),
        place("Penn Station", 40.9, -73.5), // a different place far away with the same name
      ],
      here,
      5
    );
    expect(suggestions.map((s) => s.name)).toEqual(["Penn Station", "Penn Station"]);
    expect(suggestions[1].distanceMeters).toBeGreaterThan(10_000);
  });

  it("keeps the search's own order when asked for the best match", () => {
    const suggestions = toPlaceSuggestions(
      [place("Far but right", 40.9, -73.5), place("Near", 40.749, -73.986)],
      here,
      5,
      "relevance"
    );
    expect(suggestions.map((s) => s.name)).toEqual(["Far but right", "Near"]);
    expect(suggestions[0].latitude).toBe(40.9);
  });
});
