// Turns Google Places results into a few practical answers for "Where is it?":
// real places near the user, nearest first, each with a short address and how
// far away it is.

export interface Coords {
  latitude: number;
  longitude: number;
}

export interface PlaceResult {
  displayName?: { text?: string };
  shortFormattedAddress?: string;
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
}

export interface PlaceSuggestion {
  name: string;
  address: string | null;
  distanceMeters: number | null;
  latitude: number | null;
  longitude: number | null;
}

// Straight-line distance in meters.
export function distanceMeters(a: Coords, b: Coords): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Whether two names plainly refer to one place ("Penn Station" and "New York
// Penn Station"): one contains the other.
function sameName(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x.includes(y) || y.includes(x);
}

// Within this distance, results with overlapping names are one place listed twice.
const DUPLICATE_RADIUS_METERS = 100;

// Named places only, at most `limit`: nearest first, or in the search's own
// best-match order. The same place listed twice under overlapping names is
// shown once.
export function toPlaceSuggestions(
  places: PlaceResult[],
  origin: Coords,
  limit: number,
  order: "distance" | "relevance" = "distance"
): PlaceSuggestion[] {
  const candidates: (PlaceSuggestion & { at: Coords | null })[] = [];
  for (const place of places) {
    const name = place.displayName?.text?.trim();
    if (!name) continue;
    const { latitude, longitude } = place.location ?? {};
    const at = typeof latitude === "number" && typeof longitude === "number" ? { latitude, longitude } : null;
    candidates.push({
      name,
      address: place.shortFormattedAddress ?? place.formattedAddress ?? null,
      distanceMeters: at ? Math.round(distanceMeters(origin, at)) : null,
      latitude: at?.latitude ?? null,
      longitude: at?.longitude ?? null,
      at,
    });
  }
  if (order === "distance") candidates.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));

  const kept: typeof candidates = [];
  for (const c of candidates) {
    const duplicate = kept.some(
      (k) =>
        sameName(k.name, c.name) &&
        (k.at && c.at ? distanceMeters(k.at, c.at) <= DUPLICATE_RADIUS_METERS : k.name.toLowerCase() === c.name.toLowerCase())
    );
    if (duplicate) continue;
    kept.push(c);
    if (kept.length === limit) break;
  }
  return kept.map(({ at: _at, ...suggestion }) => suggestion);
}
