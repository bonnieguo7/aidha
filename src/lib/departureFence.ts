import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { distanceMeters, recheckDepartures } from "./departureRecheck";
import type { Coords } from "./geocoding";
import {
  FENCE_RADIUS_METERS,
  geofencesAvailable,
  getOrigin,
  hasAlwaysAccess,
  onLeftOrigin,
  requestAlwaysAccess,
  serialQueue,
  setOrigin,
} from "./geofences";
import { supabase } from "./supabase";
import { withTimeout } from "./withTimeout";

// Keeps "leaving by" times right while Aidha is closed. The phone watches one
// circle around where they were last worked out from; when the user leaves it,
// iOS wakes the app, the times are worked out again and the circle moves along.

const ENABLED_KEY = "departure-fence:enabled";
const LOCATION_TIMEOUT_MS = 8000;

// "blocked": switched on, but iOS hasn't been given "Always" location access.
export type FenceStatus = "unavailable" | "off" | "blocked" | "on";

// Moves run one at a time, so two can't overwrite each other's circle.
const inTurn = serialQueue();

// Never prompts, since it also runs in the background.
async function currentPosition(): Promise<Coords | null> {
  try {
    const position =
      (await Location.getLastKnownPositionAsync({ maxAge: 15_000, requiredAccuracy: 200 })) ??
      (await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        LOCATION_TIMEOUT_MS
      ));
    return { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch {
    return null;
  }
}

async function removeFence(): Promise<void> {
  try {
    await setOrigin(null);
  } catch (err) {
    console.error("departureFence: couldn't stop", err);
  }
}

async function isEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(ENABLED_KEY)) === "true";
}

async function followUser(): Promise<void> {
  const position = await currentPosition();
  if (!position) return;
  const previous = await getOrigin();
  // Before the recheck, which needs the network: if iOS cuts that short, the
  // next move is still noticed.
  await setOrigin(position);
  // Null offline too, so this doesn't mean signed out - signing out removes the fence.
  const { data } = await supabase.auth.getSession();
  if (data.session) await recheckDepartures(previous, position);
}

onLeftOrigin(() =>
  inTurn(async () => {
    if (await isEnabled()) await followUser();
  })
);

export async function getFenceStatus(): Promise<FenceStatus> {
  if (!geofencesAvailable) return "unavailable";
  if (!(await isEnabled())) return "off";
  return (await hasAlwaysAccess()) ? "on" : "blocked";
}

// Puts the fence up if it should be and isn't, or if the user has left it
// without the app being told. Called whenever the app comes to the front.
export function syncFence(): Promise<void> {
  return inTurn(async () => {
    if ((await getFenceStatus()) !== "on") return;
    const center = await getOrigin();
    const position = await currentPosition();
    if (center && (!position || distanceMeters(center, position) <= FENCE_RADIUS_METERS)) return;
    await followUser();
  }).catch((err) => console.error("departureFence: couldn't start", err));
}

// Switches it on, asking for location access if needed.
export async function enableFence(): Promise<FenceStatus> {
  if (!geofencesAvailable) return "unavailable";
  // First, so access granted later in Settings is enough to start it.
  await AsyncStorage.setItem(ENABLED_KEY, "true");
  await requestAlwaysAccess();
  syncFence();
  return getFenceStatus();
}

export async function disableFence(): Promise<void> {
  await AsyncStorage.setItem(ENABLED_KEY, "false");
  await inTurn(removeFence);
}

// For signing out: the setting stays, for whoever signs in next on this phone.
export async function pauseFence(): Promise<void> {
  if (geofencesAvailable) await inTurn(removeFence);
}
