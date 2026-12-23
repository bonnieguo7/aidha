import { formatDistance, type NearbyPlace } from "./placeSuggestions";
import { placeLabel, shouldResolvePlace, tidyName } from "./resolvePlace";

// What the location search screen lists.

// How the user settled on a location: a real place from the search, one they've
// used before, or their own words.
export interface LocationChoice {
  text: string;
  kind: "place" | "recent" | "typed";
}

export const MIN_SEARCH_LENGTH = 2;

export interface PlaceRow {
  name: string;
  detail: string;
  // What's saved if this one is picked.
  label: string;
}

// Whether to look the words up at all. "Home" or "my gym" are places only the
// user knows; searching would turn up strangers'.
export function isSearchable(query: string): boolean {
  const text = query.trim();
  return text.length >= MIN_SEARCH_LENGTH && shouldResolvePlace({ raw_text: text, place_type: "none" });
}

export function toPlaceRows(places: NearbyPlace[], locale?: string): PlaceRow[] {
  const rows = new Map<string, PlaceRow>();
  for (const place of places) {
    const name = tidyName(place.name);
    const label = placeLabel(name, place.address);
    const distance = place.distanceMeters !== null ? formatDistance(place.distanceMeters, locale) : null;
    rows.set(label, { name, label, detail: [distance, place.address].filter(Boolean).join(" · ") });
  }
  return [...rows.values()];
}

// The user's usual places that contain what's been typed - all of them before
// anything has been, or while the box still holds the current location.
export function matchingRecent(query: string, recent: string[], current: string): string[] {
  const text = query.trim().toLowerCase();
  if (!text || text === current.trim().toLowerCase()) return recent;
  return recent.filter((place) => place.toLowerCase().includes(text));
}
