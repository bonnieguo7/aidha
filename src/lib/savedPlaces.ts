import type { ParsedTask, PlaceType } from "../types/task";
import { geocodeLocation, type Coords } from "./geocoding";
import { getCurrentUserLocation } from "./locationPermission";
import type { LocationChoice } from "./locationSearch";
import { shouldResolvePlace } from "./resolvePlace";
import { supabase } from "./supabase";

// Places the user has named, set in Profile: home, work, and any others ("Gym",
// "Mom's"). Which one some words mean is worked out on the phone.

export interface SavedPlace extends Coords {
  // "home", "work", or as the user typed it.
  name: string;
  address: string;
}

export const HOME = "home";
export const WORK = "work";
export const MAX_PLACE_NAME_LENGTH = 40;

// Other words for the two every user has.
const BUILT_IN = new Map([
  ["home", HOME],
  ["house", HOME],
  ["apartment", HOME],
  ["apt", HOME],
  ["flat", HOME],
  ["place", HOME],
  ["work", WORK],
  ["office", WORK],
  ["workplace", WORK],
]);

const withoutLead = (text: string) =>
  text
    .trim()
    .replace(/^(at|to)\s+/i, "")
    .replace(/^(my|our|the)\s+/i, "");

// The same for every way of saying a place: "the gym" and "Gym", or "mom's
// house", "Moms" and "Mom".
function placeKey(text: string): string {
  const key = withoutLead(text)
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/\s+/g, " ")
    .replace(/ (house|home|place|apartment|apt|flat)$/, "");
  return key.length > 3 && /[^s]s$/.test(key) ? key.slice(0, -1) : key;
}

// "home" or "work" if that's what some words mean, saved or not.
export function builtInPlace(text: string): string | null {
  return BUILT_IN.get(placeKey(text)) ?? null;
}

// The saved place some words mean, if any.
export function findSavedPlace(text: string | null | undefined, places: SavedPlace[]): SavedPlace | null {
  if (!text?.trim()) return null;
  const key = placeKey(text);
  // A place named "Office" comes before office meaning work.
  const builtIn = builtInPlace(text);
  return places.find((p) => placeKey(p.name) === key) ?? places.find((p) => p.name === builtIn) ?? null;
}

// What to save a place as, from how the user put it: "the gym" -> "Gym".
export function placeNameFrom(text: string): string {
  return builtInPlace(text) ?? asTyped(text);
}

// What to save a new place the user names in Profile. Only "home" and "work" are
// the built-in two there, so "Apartment" or "Office" can be places of their own.
export function newPlaceName(text: string): string {
  const plain = withoutLead(text).toLowerCase();
  return plain === HOME || plain === WORK ? plain : asTyped(text);
}

function asTyped(text: string): string {
  const name = withoutLead(text).slice(0, MAX_PLACE_NAME_LENGTH).trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// The saved place already going by a name, without "apartment" meaning home.
export function placeNamed(name: string, places: SavedPlace[]): SavedPlace | null {
  return places.find((p) => placeKey(p.name) === placeKey(name)) ?? null;
}

export function savedPlaceLabel(name: string): string {
  return name === HOME ? "Home" : name === WORK ? "Work" : name;
}

// Whether a location can be found on a map, unlike "the gym" or "mom's house".
export function isFindable(text: string, placeType: PlaceType | null): boolean {
  return placeType === "specific_address" || shouldResolvePlace({ raw_text: text, place_type: placeType ?? "none" } as ParsedTask["location"]);
}

// Null if they couldn't be read, which isn't the same as none being set.
export async function fetchSavedPlaces(): Promise<SavedPlace[] | null> {
  const { data, error } = await supabase.from("saved_places").select("name, address, latitude, longitude");
  if (error || !data) return null;
  return (data as SavedPlace[]).sort((a, b) => a.name.localeCompare(b.name));
}

// Saves (or with null, removes) one. Returns an error message, or null.
export async function savePlace(name: string, choice: LocationChoice | null): Promise<string | null> {
  const failed = "Couldn't save that place. Please try again.";
  if (!choice) {
    const { error } = await supabase.from("saved_places").delete().eq("name", name);
    return error ? failed : null;
  }
  if (!isFindable(choice.text, choice.kind === "place" ? "specific_address" : "none")) {
    return "Pick an address or a place from the search.";
  }
  const found = await geocodeLocation(choice.text, (await getCurrentUserLocation()) ?? undefined);
  if (!found) return "Couldn't find that place. Try a full address.";
  const { error } = await supabase
    .from("saved_places")
    .upsert({ name, address: choice.text, latitude: found.latitude, longitude: found.longitude }, { onConflict: "user_id,name" });
  return error ? failed : null;
}
