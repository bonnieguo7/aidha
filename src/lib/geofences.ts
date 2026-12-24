import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Platform } from "react-native";
import type { Coords } from "./geocoding";

// The circles iOS watches while Aidha is closed: one around where the user last
// was (departureFence.ts) and one around each place they want a reminder on
// reaching (arrivals.ts).
//
// They share a single background task because restarting any geofencing task
// stops every circle the app has, not just that task's.
//
// iOS only: Android needs its own background permission and Play Store review.

const TASK_NAME = "departure-fence";
const ORIGIN_KEY = "departure-fence:center";
const ARRIVALS_KEY = "arrival-fences";
const ORIGIN_ID = "origin";

// About a six-minute walk, so a move too small to notice stays within
// DEPARTURE_BUFFER_MINUTES.
export const FENCE_RADIUS_METERS = 500;
// Close to the door, but not below what iOS can reliably notice.
export const ARRIVAL_RADIUS_METERS = 150;
// iOS allows 20 in all, and the origin needs one.
export const MAX_ARRIVAL_FENCES = 19;

export interface ArrivalFence extends Coords {
  id: string;
}

type OriginHandler = () => Promise<void>;
type ArrivalHandler = (id: string, isInside: boolean) => Promise<void>;
let originHandler: OriginHandler = async () => {};
let arrivalHandler: ArrivalHandler = async () => {};

export function onLeftOrigin(handler: OriginHandler): void {
  originHandler = handler;
}
// Called for every report, including iOS saying where the user already was when
// a circle went up - so being inside doesn't by itself mean they just arrived.
export function onArrivalFence(handler: ArrivalHandler): void {
  arrivalHandler = handler;
}

// Runs what it's given one at a time, in order.
export function serialQueue(): <T>(work: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (work) => {
    const result = last.then(work);
    last = result.catch(() => {});
    return result;
  };
}
const inTurn = serialQueue();

export async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export const geofencesAvailable = (() => {
  if (Platform.OS !== "ios") return false;
  try {
    // Throws on a build from before this was added.
    const TaskManager = require("expo-task-manager") as typeof import("expo-task-manager");
    TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(
      TASK_NAME,
      async ({ data, error }) => {
        const id = data?.region?.identifier;
        if (error || !id) return;
        const isInside = data.eventType === Location.GeofencingEventType.Enter;
        try {
          if (id !== ORIGIN_ID) await arrivalHandler(id, isInside);
          else if (!isInside) await originHandler();
        } catch (err) {
          console.error("geofences: couldn't handle an event", err);
        }
      }
    );
    return true;
  } catch {
    return false;
  }
})();

export async function hasAlwaysAccess(): Promise<boolean> {
  return (await Location.getBackgroundPermissionsAsync()).granted;
}

export async function requestAlwaysAccess(): Promise<boolean> {
  const foreground = await Location.requestForegroundPermissionsAsync();
  return foreground.granted && (await Location.requestBackgroundPermissionsAsync()).granted;
}

const isUp = () => Location.hasStartedGeofencingAsync(TASK_NAME);
const readArrivals = async () => (await readJson<ArrivalFence[]>(ARRIVALS_KEY)) ?? [];

// Swaps in the whole set, since iOS can't be given just the changes.
async function putUp(origin: Coords | null, arrivals: ArrivalFence[]): Promise<void> {
  const regions: Location.LocationRegion[] = [
    ...(origin
      ? [{ identifier: ORIGIN_ID, ...origin, radius: FENCE_RADIUS_METERS, notifyOnEnter: false, notifyOnExit: true }]
      : []),
    ...arrivals.map(({ id, latitude, longitude }) => ({
      identifier: id,
      latitude,
      longitude,
      radius: ARRIVAL_RADIUS_METERS,
      notifyOnEnter: true,
      notifyOnExit: true,
    })),
  ];
  if (regions.length > 0) await Location.startGeofencingAsync(TASK_NAME, regions);
  else if (await isUp()) await Location.stopGeofencingAsync(TASK_NAME);
}

// Where the origin circle is, or null if it isn't up.
export async function getOrigin(): Promise<Coords | null> {
  return (await isUp()) ? readJson<Coords>(ORIGIN_KEY) : null;
}

export function setOrigin(origin: Coords | null): Promise<void> {
  return inTurn(async () => {
    await putUp(origin, await readArrivals());
    // Only once it's up, so a failure is tried again.
    if (origin) await AsyncStorage.setItem(ORIGIN_KEY, JSON.stringify(origin));
    else await AsyncStorage.removeItem(ORIGIN_KEY);
  });
}

export function setArrivalFences(fences: ArrivalFence[]): Promise<void> {
  return inTurn(async () => {
    const isSame = JSON.stringify(fences) === JSON.stringify(await readArrivals());
    if (isSame && (fences.length === 0 || (await isUp()))) return;
    await putUp(await readJson<Coords>(ORIGIN_KEY), fences);
    await AsyncStorage.setItem(ARRIVALS_KEY, JSON.stringify(fences));
  });
}
