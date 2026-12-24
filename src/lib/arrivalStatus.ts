import type { PlaceType } from "../types/task";
import { isFindable, savedPlaceName, type SavedPlaceName, type SavedPlaces } from "./savedPlaces";

// What stands between an arrival reminder and working, worst first.
export type ArrivalStatus =
  | { kind: "off" | "unavailable" | "choosePlace" | "needsAccess" | "shown" | "checking" | "notSetUp" | "ready" }
  // Couldn't find out whether it's been set.
  | { kind: "unknownPlace"; name: SavedPlaceName }
  | { kind: "setPlace"; name: SavedPlaceName };

export function arrivalStatus(input: {
  isOn: boolean;
  isAvailable: boolean;
  text: string;
  placeType: PlaceType | null;
  // Null if they couldn't be read.
  places: SavedPlaces | null;
  hasAccess: boolean;
  remindedAt?: string | null;
  // Whether the phone is watching for it: null while finding out, undefined
  // before the task is saved.
  isWatching?: boolean | null;
}): ArrivalStatus {
  if (!input.isOn) return { kind: "off" };
  if (!input.isAvailable) return { kind: "unavailable" };
  if (input.remindedAt) return { kind: "shown" };
  const name = savedPlaceName(input.text);
  if (name && !input.places) return { kind: "unknownPlace", name };
  if (name && !input.places![name]) return { kind: "setPlace", name };
  if (!name && !isFindable(input.text, input.placeType)) return { kind: "choosePlace" };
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
      return `Aidha doesn't know where ${status.name} is yet.`;
    case "unknownPlace":
      return `Couldn't check where ${status.name} is. Try again when you're online.`;
    case "checking":
      return "Setting up…";
    case "notSetUp":
      return "Not set up yet. Check your connection, or pick the exact place.";
    case "choosePlace":
      return "Pick the exact place, so Aidha knows when you're there.";
    case "needsAccess":
      return "Needs Always location access, so it works while Aidha is closed.";
    case "ready":
      return "You'll get one reminder, the next time you arrive.";
  }
}
