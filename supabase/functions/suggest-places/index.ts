import { z } from "https://esm.sh/zod@3.23.8";
import { corsHeaders } from "../_shared/cors.ts";
import { describeGoogleError } from "../_shared/googleError.ts";
import { toPlaceSuggestions, type PlaceResult } from "../_shared/placeSuggestions.ts";

// Suggests real places for a "Where is it?" question in the new-task chat:
// given the kind of place the user is probably going to ("Amtrak station",
// "Barry's") and where they are, returns the nearest matches from Google
// Places. The model only describes what to look for - it never names places
// itself, so nothing on a button is made up.
const GOOGLE_MAPS_API_KEY = Deno.env.get("GOOGLE_MAPS_API_KEY");

// Search within roughly a metro area of the user.
const SEARCH_RADIUS_METERS = 30_000;
const MAX_RESULTS = 3;
// A few more when looking for one particular place, since the app filters them.
const MAX_MATCH_RESULTS = 5;

// Google Places (New) types worth filtering to - transit places, where a bare
// name search ("Amtrak") otherwise returns lounges, ticket offices and subway
// stops alongside the stations.
const PLACE_TYPES = ["train_station", "bus_station", "subway_station", "airport", "ferry_terminal"] as const;

const requestSchema = z.object({
  query: z.string().trim().min(1).max(80),
  type: z.enum(PLACE_TYPES).optional().catch(undefined),
  // "relevance" keeps Google's best-match order, for finding a named place.
  order: z.enum(["distance", "relevance"]).optional().catch(undefined),
  near: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
});

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (!GOOGLE_MAPS_API_KEY) {
    return jsonResponse({ error: "Server misconfigured: GOOGLE_MAPS_API_KEY is not set." }, 500);
  }

  let requestBody: unknown;
  try {
    requestBody = await req.json();
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }
  const parsed = requestSchema.safeParse(requestBody);
  if (!parsed.success) {
    return jsonResponse({ error: "Invalid request.", details: parsed.error.flatten() }, 400);
  }
  const { query, near, type, order = "distance" } = parsed.data;

  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "places.displayName,places.shortFormattedAddress,places.formattedAddress,places.location",
      },
      body: JSON.stringify({
        textQuery: query,
        pageSize: 10,
        ...(type ? { includedType: type, strictTypeFiltering: true } : {}),
        locationBias: { circle: { center: near, radius: SEARCH_RADIUS_METERS } },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const error = describeGoogleError(`Places (New) HTTP ${res.status}`, {
        status: data?.error?.status,
        message: data?.error?.message,
      });
      console.error("suggest-places: Places error", { query, status: res.status, error });
      return jsonResponse({ places: [], error }, 200);
    }
    const places = toPlaceSuggestions(
      (data.places ?? []) as PlaceResult[],
      near,
      order === "relevance" ? MAX_MATCH_RESULTS : MAX_RESULTS,
      order
    );
    return jsonResponse({ places }, 200);
  } catch (err) {
    console.error("suggest-places: request failed", { query, err: String(err) });
    return jsonResponse({ places: [], error: String(err) }, 200);
  }
});
