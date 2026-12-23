import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Platform } from "react-native";
import { distanceMeters, recheckDepartures } from "./departureRecheck";
import type { Coords } from "./geocoding";
import { supabase } from "./supabase";
import { withTimeout } from "./withTimeout";

// Keeps "leaving by" times right while Aidha is closed. The phone watches one
// circle around where they were last worked out from; when the user leaves it,
// iOS wakes the app, the times are worked out again and the circle moves along.
//
// iOS only: Android needs its own background permission and Play Store review.

const TASK_NAME = "departure-fence";
const ENABLED_KEY = "departure-fence:enabled";
const CENTER_KEY = "departure-fence:center";

// About a six-minute walk, so a move too small to notice stays within
// DEPARTURE_BUFFER_MINUTES.
export const FENCE_RADIUS_METERS = 500;
const LOCATION_TIMEOUT_MS = 8000;

// "blocked": switched on, but iOS hasn't been given "Always" location access.
export type FenceStatus = "unavailable" | "off" | "blocked" | "on";

// Fence changes run one at a time, so two can't overwrite each other's circle.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

async function readCenter(): Promise<Coords | null> {
  try {
    const raw = await AsyncStorage.getItem(CENTER_KEY);
    return raw ? (JSON.parse(raw) as Coords) : null;
  } catch {
    return null;
  }
}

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

async function moveFence(center: Coords): Promise<void> {
  await Location.startGeofencingAsync(TASK_NAME, [
    { identifier: "origin", ...center, radius: FENCE_RADIUS_METERS, notifyOnEnter: false, notifyOnExit: true },
  ]);
  await AsyncStorage.setItem(CENTER_KEY, JSON.stringify(center));
}

async function removeFence(): Promise<void> {
  try {
    if (await Location.hasStartedGeofencingAsync(TASK_NAME)) await Location.stopGeofencingAsync(TASK_NAME);
    await AsyncStorage.removeItem(CENTER_KEY);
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
  const previous = await readCenter();
  // Before the recheck, which needs the network: if iOS cuts that short, the
  // next move is still noticed.
  await moveFence(position);
  // Null offline too, so this doesn't mean signed out - signing out removes the fence.
  const { data } = await supabase.auth.getSession();
  if (data.session) await recheckDepartures(previous, position);
}

const isAvailable = (() => {
  if (Platform.OS !== "ios") return false;
  try {
    // Throws on a build from before this was added.
    const TaskManager = require("expo-task-manager") as typeof import("expo-task-manager");
    TaskManager.defineTask<{ eventType: Location.GeofencingEventType }>(TASK_NAME, async ({ data, error }) => {
      // iOS also reports being inside a new circle, whatever notifyOnEnter says.
      if (error || data?.eventType !== Location.GeofencingEventType.Exit) return;
      await inTurn(async () => {
        if (await isEnabled()) await followUser();
      }).catch((err) => console.error("departureFence: recheck failed", err));
    });
    return true;
  } catch {
    return false;
  }
})();

export async function getFenceStatus(): Promise<FenceStatus> {
  if (!isAvailable) return "unavailable";
  if (!(await isEnabled())) return "off";
  const { granted } = await Location.getBackgroundPermissionsAsync();
  return granted ? "on" : "blocked";
}

// Puts the fence up if it should be and isn't, or if the user has left it
// without the app being told. Called whenever the app comes to the front.
export function syncFence(): Promise<void> {
  return inTurn(async () => {
    if ((await getFenceStatus()) !== "on") return;
    const isUp = await Location.hasStartedGeofencingAsync(TASK_NAME);
    const center = await readCenter();
    const position = await currentPosition();
    if (isUp && center && (!position || distanceMeters(center, position) <= FENCE_RADIUS_METERS)) return;
    await followUser();
  }).catch((err) => console.error("departureFence: couldn't start", err));
}

// Switches it on, asking for location access if needed.
export async function enableFence(): Promise<FenceStatus> {
  if (!isAvailable) return "unavailable";
  // First, so access granted later in Settings is enough to start it.
  await AsyncStorage.setItem(ENABLED_KEY, "true");
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (foreground.granted) await Location.requestBackgroundPermissionsAsync();
  syncFence();
  return getFenceStatus();
}

export async function disableFence(): Promise<void> {
  await AsyncStorage.setItem(ENABLED_KEY, "false");
  await inTurn(removeFence);
}

// For signing out: the setting stays, for whoever signs in next on this phone.
export async function pauseFence(): Promise<void> {
  if (isAvailable) await inTurn(removeFence);
}
