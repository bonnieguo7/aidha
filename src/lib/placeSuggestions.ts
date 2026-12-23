import { getCurrentUserLocation } from "./locationPermission";
import { supabase } from "./supabase";

// A tappable answer to a question in the new-task chat. `text` is what gets
// sent; `detail` is an optional second line (how far away, the address).
export interface ReplyOption {
  text: string;
  detail?: string;
}

export interface NearbyPlace {
  name: string;
  address: string | null;
  distanceMeters: number | null;
  latitude?: number | null;
  longitude?: number | null;
}

const MAX_OPTIONS = 6;

// "0.4 mi" in the US (and the UK), "650 m" / "3.2 km" elsewhere.
export function formatDistance(meters: number, locale: string = Intl.DateTimeFormat().resolvedOptions().locale): string {
  if (/^en-(US|GB|LR|MM)/i.test(locale)) {
    const miles = meters / 1609.344;
    return miles < 10 ? `${miles.toFixed(1)} mi` : `${Math.round(miles)} mi`;
  }
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  const km = meters / 1000;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

// Nearby places that fit the question first, then the user's own usual places
// (minus any already listed), up to six in all.
export function mergeLocationOptions(
  places: NearbyPlace[],
  recent: string[],
  locale?: string
): ReplyOption[] {
  const options: ReplyOption[] = [];
  const seen = new Set<string>();
  for (const place of places) {
    const key = place.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const detail = [place.distanceMeters !== null ? formatDistance(place.distanceMeters, locale) : null, place.address]
      .filter(Boolean)
      .join(" · ");
    options.push(detail ? { text: place.name, detail } : { text: place.name });
  }
  for (const name of recent) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({ text: name });
  }
  return options.slice(0, MAX_OPTIONS);
}

// One place lookup from a position already in hand. Null if it couldn't be
// made, which is different from finding nothing.
export async function searchPlaces(
  query: string,
  near: { latitude: number; longitude: number },
  order: "distance" | "relevance" = "relevance",
  type?: string
): Promise<NearbyPlace[] | null> {
  try {
    const { data, error } = await supabase.functions.invoke("suggest-places", {
      body: { query, near, order, ...(type ? { type } : {}) },
    });
    if (error || data?.error || !Array.isArray(data?.places)) return null;
    return data.places as NearbyPlace[];
  } catch {
    return null;
  }
}

// Real places of the given kind ("Amtrak station") nearest the user. Empty if
// location isn't available or the lookup fails - the usual places still show.
export async function fetchNearbyPlaces(
  query: string,
  type?: string,
  // "distance" for "which one near me?"; "relevance" to find the particular
  // place the words name.
  order: "distance" | "relevance" = "distance"
): Promise<NearbyPlace[]> {
  const near = await getCurrentUserLocation();
  if (!near) return [];
  return (await searchPlaces(query, near, order, type)) ?? [];
}
