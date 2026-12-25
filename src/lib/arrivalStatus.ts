import type { PlaceType } from "../types/task";
import { builtInPlace, findSavedPlace, isFindable, placeNameFrom, savedPlaceLabel, type SavedPlace } from "./savedPlaces";

// What stands between an arrival reminder and working, worst first.
export type ArrivalStatus =
  | { kind: "off" | "unavailable" | "needsAccess" | "shown" | "checking" | "notSetUp" | "ready" }
  // Couldn't find out whether it's been set.
  | { kind: "unknownPlace"; name: string }
  // Somewhere only the user can say.
  | { kind: "setPlace"; name: string };

export function arrivalStatus(input: {
  isOn: boolean;
  isAvailable: boolean;
  text: string;
  placeType: PlaceType | null;
  // Null if they couldn't be read.
  places: SavedPlace[] | null;
  hasAccess: boolean;
  remindedAt?: string | null;
  // Whether the phone is watching for it: null while finding out, undefined
  // before the task is saved.
  isWatching?: boolean | null;
}): ArrivalStatus {
  if (!input.isOn) return { kind: "off" };
  if (!input.isAvailable) return { kind: "unavailable" };
  if (input.remindedAt) return { kind: "shown" };
  const isSaved = findSavedPlace(input.text, input.places ?? []) !== null;
  if (!isSaved && (builtInPlace(input.text) || !isFindable(input.text, input.placeType))) {
    return { kind: input.places ? "setPlace" : "unknownPlace", name: placeNameFrom(input.text) };
  }
  if (!input.hasAccess) return { kind: "needsAccess" };
  if (input.isWatching === null) return { kind: "checking" };
  return { kind: input.isWatching === false ? "notSetUp" : "ready" };
}

export function arrivalMessage(status: ArrivalStatus): string {
  switch (status.kind) {
    case "off":
      return "One reminder, the next time you arrive.";
    case "unavailable":
      return "This needs the newest version of Aidha on an iPhone.";
    case "shown":
      return "You've been reminded. Switch off and on to be reminded again.";
    case "setPlace":
      return `Aidha doesn't know where ${savedPlaceLabel(status.name)} is yet.`;
    case "unknownPlace":
      return `Couldn't check where ${savedPlaceLabel(status.name)} is. Try again when you're online.`;
    case "checking":
      return "Setting up…";
    case "notSetUp":
      return "Not set up yet. Check your connection, or pick the exact place.";
    case "needsAccess":
      return "Needs Always location access, so it works while Aidha is closed.";
    case "ready":
      return "You'll get one reminder, the next time you arrive.";
  }
}
