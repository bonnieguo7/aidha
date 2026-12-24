import { fetchNearbyPlaces, type NearbyPlace } from "./placeSuggestions";
import type { ParsedTask } from "../types/task";

// Turning a place the user named ("Mellow nails in douglaston") into the real
// one, so what's saved is the actual business and its address rather than the
// words they typed.

export interface PlaceMatch {
  // What's saved as the task's location: "Mellow Nails, 242-02 61st Ave, Douglaston".
  label: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}

const MAX_MATCHES = 3;
// Places only the user can know - searching for these would turn up strangers'.
const PERSONAL = /\b(my|our|home|house|apartment|apt|flat|dorm|work|(?<!post )office|school|friend'?s?|mom'?s?|dad'?s?|parents'?)\b/i;
const FILLER = new Set(["the", "a", "an", "in", "at", "on", "of", "and", "near", "by", "to"]);

export function shouldResolvePlace(location: ParsedTask["location"]): boolean {
  if (!location?.raw_text.trim()) return false;
  // "work", "the gym" - a kind of place rather than a particular one.
  if (location.place_type === "category") return false;
  return !PERSONAL.test(location.raw_text);
}

// Lowercased words without punctuation, filler or plural "s".
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !FILLER.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

// Whether a search result is plausibly the place that was named, not just the
// nearest similar business: either its name starts the way the user's words
// say ("Umeko Sushi" for "Umeko"), or everything they typed appears in its
// name and address ("Mellow Nails", Douglaston).
export function isLikelyMatch(query: string, place: Pick<NearbyPlace, "name" | "address">): boolean {
  const asked = words(query);
  const name = words(place.name);
  if (asked.length === 0 || name.length === 0) return false;
  if (asked.includes(name[0])) return true;
  const known = new Set([...name, ...words(place.address ?? "")]);
  return asked.every((w) => known.has(w));
}

export function placeLabel(name: string, address: string | null): string {
  const clean = (address ?? "")
    .replace(/,\s*(USA|United States)$/i, "")
    .replace(/\s+\d{5}(-\d{4})?(?=,|$)/, "")
    .trim();
  if (!clean) return name;
  // A street address search comes back with the address as its "name".
  if (/^\d/.test(name) || clean.toLowerCase().startsWith(name.toLowerCase())) return clean;
  return `${name}, ${clean}`;
}

// Some listings shout ("MELLOW NAILS & SPA"). Longer all-capital names are
// given normal capitals; short ones are probably initials ("AMC", "H&M").
export function tidyName(name: string): string {
  if (name !== name.toUpperCase() || name.replace(/[^A-Z]/g, "").length <= 5) return name;
  return name.toLowerCase().replace(/(^|[\s\-(&/])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());
}

export function toMatches(query: string, places: NearbyPlace[]): PlaceMatch[] {
  return places
    .filter((p) => isLikelyMatch(query, p))
    .slice(0, MAX_MATCHES)
    .map((p) => ({
      label: placeLabel(tidyName(p.name), p.address),
      name: tidyName(p.name),
      address: p.address,
      latitude: p.latitude ?? null,
      longitude: p.longitude ?? null,
    }));
}

// Real places matching what the user typed, best first. Empty if there's no
// good match, location isn't available, or the search fails.
export async function findPlace(query: string): Promise<PlaceMatch[]> {
  return toMatches(query, await fetchNearbyPlaces(query, undefined, "relevance"));
}

// The task with the found place as its location.
export function withPlace(task: ParsedTask, match: PlaceMatch | null): ParsedTask {
  if (!match || !task.location) return task;
  return { ...task, location: { raw_text: match.label, place_type: "specific_address" } };
}
