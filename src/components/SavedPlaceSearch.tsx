import { useState } from "react";
import { Alert } from "react-native";
import { syncArrivals } from "../lib/arrivals";
import type { LocationChoice } from "../lib/locationSearch";
import { savedPlaceLabel, savePlace } from "../lib/savedPlaces";
import LocationSearch from "./LocationSearch";

// Asks where one of the user's own places is, and saves it. Mount it to open it.
export default function SavedPlaceSearch({
  name,
  address = "",
  onDone,
}: {
  name: string;
  // Where it is now, if it's already saved.
  address?: string;
  onDone: () => void;
}) {
  const [isSaving, setIsSaving] = useState(false);

  async function pick(choice: LocationChoice | null) {
    setIsSaving(true);
    const error = await savePlace(name, choice).catch(() => "Couldn't save that place. Please try again.");
    if (error) Alert.alert(`${savedPlaceLabel(name)} not saved`, error);
    else syncArrivals();
    onDone();
  }

  if (isSaving) return null;
  return (
    <LocationSearch
      title={`Where's ${savedPlaceLabel(name)}?`}
      initial={address}
      showSavedPlaces={false}
      onPick={pick}
      onClose={onDone}
    />
  );
}
