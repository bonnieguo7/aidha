import { useState } from "react";
import { Alert } from "react-native";
import { syncArrivals } from "../lib/arrivals";
import type { LocationChoice } from "../lib/locationSearch";
import { savePlace, SAVED_PLACE_LABELS, type SavedPlaceName, type SavedPlaces } from "../lib/savedPlaces";
import LocationSearch from "./LocationSearch";

// Asks where the user's home or work is, and saves it. Mount it to open it.
export default function SavedPlaceSearch({
  name,
  places,
  onDone,
}: {
  name: SavedPlaceName;
  places: SavedPlaces | null;
  onDone: () => void;
}) {
  const [isSaving, setIsSaving] = useState(false);

  async function pick(choice: LocationChoice | null) {
    setIsSaving(true);
    const error = await savePlace(name, choice).catch(() => "Couldn't save that place. Please try again.");
    if (error) Alert.alert(`${SAVED_PLACE_LABELS[name]} not saved`, error);
    else syncArrivals();
    onDone();
  }

  if (isSaving) return null;
  return (
    <LocationSearch
      title={`Where's ${name}?`}
      initial={places?.[name]?.address ?? ""}
      onPick={pick}
      onClose={onDone}
    />
  );
}
