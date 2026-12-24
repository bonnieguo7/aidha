import type { ParsedTask, PlaceType } from "../types/task";
import { geocodeLocation, type Coords } from "./geocoding";
import { getCurrentUserLocation } from "./locationPermission";
import type { LocationChoice } from "./locationSearch";
import { shouldResolvePlace } from "./resolvePlace";
import { supabase } from "./supabase";

// Where the user's own "home" and "work" are, set in Profile.

export type SavedPlaceName = "home" | "work";
export interface SavedPlace extends Coords {
  name: SavedPlaceName;
  address: string;
}
export type SavedPlaces = Partial<Record<SavedPlaceName, SavedPlace>>;

export const SAVED_PLACE_LABELS: Record<SavedPlaceName, string> = { home: "Home", work: "Work" };

const NAMES: Record<string, SavedPlaceName> = {
  home: "home",
  house: "home",
  apartment: "home",
  apt: "home",
  flat: "home",
  place: "home",
  work: "work",
  office: "work",
  workplace: "work",
};

// Which saved place some words mean, if any: "Work", "my office", "the house".
export function savedPlaceName(text: string | null | undefined): SavedPlaceName | null {
  const word = (text ?? "")
    .trim()
    .toLowerCase()
    .replace(/^(at|to) /, "")
    .replace(/^(my|our|the) /, "");
  return Object.prototype.hasOwnProperty.call(NAMES, word) ? NAMES[word] : null;
}

// Whether a location can be found on a map, unlike "the gym" or "mom's house".
export function isFindable(text: string, placeType: PlaceType | null): boolean {
  return placeType === "specific_address" || shouldResolvePlace({ raw_text: text, place_type: placeType ?? "none" } as ParsedTask["location"]);
}

// Null if they couldn't be read, which isn't the same as none being set.
export async function fetchSavedPlaces(): Promise<SavedPlaces | null> {
  const { data, error } = await supabase.from("saved_places").select("name, address, latitude, longitude");
  if (error || !data) return null;
  return Object.fromEntries((data as SavedPlace[]).map((place) => [place.name, place]));
}

// Saves (or with null, removes) one. Returns an error message, or null.
export async function savePlace(name: SavedPlaceName, choice: LocationChoice | null): Promise<string | null> {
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
