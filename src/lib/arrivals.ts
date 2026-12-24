import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import type { TaskRow } from "../types/task";
import { distanceMeters } from "./departureRecheck";
import { geocodeLocation, type Coords } from "./geocoding";
import {
  ARRIVAL_RADIUS_METERS,
  geofencesAvailable,
  hasAlwaysAccess,
  MAX_ARRIVAL_FENCES,
  onArrivalFence,
  readJson,
  requestAlwaysAccess,
  serialQueue,
  setArrivalFences,
} from "./geofences";
import { ensureNotificationPermission, notifyArrived } from "./notifications";
import { fetchSavedPlaces, isFindable, savedPlaceName, type SavedPlaces } from "./savedPlaces";
import { supabase } from "./supabase";
import { withTimeout } from "./withTimeout";

// "Print receipt when I get to work": one reminder, the next time the user
// arrives. What to say is kept on the phone, so it still works with no signal.

const REMINDERS_KEY = "arrivals:reminders";
const INSIDE_KEY = "arrivals:inside";
const SHOWN_KEY = "arrivals:shown";
// iOS gives a woken app only a few seconds.
const CHECK_TIMEOUT_MS = 4000;

type ReminderTask = Pick<TaskRow, "id" | "title" | "notes" | "location_raw_text" | "datetime">;
interface Reminder extends ReminderTask {
  fenceId: string;
}

// What's stored on the phone changes one step at a time.
const inTurn = serialQueue();
const syncInTurn = serialQueue();

const save = (key: string, value: unknown) => AsyncStorage.setItem(key, JSON.stringify(value));
const readReminders = async () => (await readJson<Reminder[]>(REMINDERS_KEY)) ?? [];
// Reminders already shown that the server may not know about yet.
const readShown = async () => (await readJson<Record<string, string>>(SHOWN_KEY)) ?? {};
const readInside = async () => (await readJson<Record<string, boolean>>(INSIDE_KEY)) ?? {};

// Tasks at the same place share a circle.
export function fenceIdFor({ latitude, longitude }: Coords): string {
  return `arrive:${latitude.toFixed(4)},${longitude.toFixed(4)}`;
}

// A task for a later day ("when I get to work on Friday") waits for that day.
export function isDueBy(datetime: string | null, now: Date): boolean {
  if (!datetime) return true;
  const day = new Date(datetime);
  day.setHours(0, 0, 0, 0);
  return day <= now;
}

async function locate(task: TaskRow, places: SavedPlaces | null): Promise<Coords | null> {
  const text = task.location_raw_text;
  if (!text) return null;
  const name = savedPlaceName(text);
  if (name) return places?.[name] ?? null;
  if (task.latitude !== null && task.longitude !== null) return { latitude: task.latitude, longitude: task.longitude };
  if (!isFindable(text, task.location_place_type)) return null;
  const near = await Location.getLastKnownPositionAsync().catch(() => null);
  const found = await geocodeLocation(text, near?.coords && { latitude: near.coords.latitude, longitude: near.coords.longitude });
  if (!found) return null;
  await supabase
    .from("tasks")
    .update({ latitude: found.latitude, longitude: found.longitude, resolved_address: found.formattedAddress })
    .eq("id", task.id)
    .eq("location_raw_text", text);
  return found;
}

async function report(id: string, at: string): Promise<boolean> {
  const { error } = await supabase.from("tasks").update({ arrival_reminded_at: at }).eq("id", id);
  return !error;
}

// iOS says where the user is as each circle goes up, but the app may be closed
// before hearing it. Without this, the first arrival could then be missed.
async function isOutside(center: Coords): Promise<boolean> {
  const position = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 200 }).catch(() => null);
  return position !== null && distanceMeters(center, position.coords) > ARRIVAL_RADIUS_METERS + 200;
}

async function sync(): Promise<void> {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return;
  const reported: string[] = [];
  for (const [id, at] of Object.entries(await readShown())) if (await report(id, at)) reported.push(id);

  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("is_completed", false)
    .eq("remind_on_arrival", true)
    .is("arrival_reminded_at", null)
    .order("created_at", { ascending: false });
  // Offline, most likely: what's already set up still stands.
  if (error || !data) return;
  const tasks = data as TaskRow[];

  const needsPlaces = tasks.some((task) => savedPlaceName(task.location_raw_text));
  const places = needsPlaces ? await fetchSavedPlaces() : {};
  if (!places) return;

  const found: Reminder[] = [];
  const fences = new Map<string, Coords>();
  for (const task of tasks) {
    const coords = await locate(task, places);
    if (!coords) continue;
    const fenceId = fenceIdFor(coords);
    if (!fences.has(fenceId) && fences.size === MAX_ARRIVAL_FENCES) continue;
    if (!fences.has(fenceId)) fences.set(fenceId, { latitude: coords.latitude, longitude: coords.longitude });
    const { id, title, notes, location_raw_text, datetime } = task;
    found.push({ id, title, notes, location_raw_text, datetime, fenceId });
  }

  // Only this part waits its turn, so a slow connection can't hold up an arrival.
  await inTurn(async () => {
    const shown = await readShown();
    // Anything shown since the tasks were read stays out until the next sync.
    const reminders = found.filter((r) => !shown[r.id]);
    for (const id of reported) delete shown[id];
    await save(SHOWN_KEY, shown);

    const before = await readInside();
    const inside: Record<string, boolean> = {};
    for (const [id, center] of fences) {
      if (id in before) inside[id] = before[id];
      else if (await isOutside(center)) inside[id] = false;
    }
    await save(INSIDE_KEY, inside);
    // Before the circles, which report back as soon as they're up.
    await save(REMINDERS_KEY, reminders);
    if (fences.size > 0 && !(await hasAlwaysAccess())) return;
    await setArrivalFences([...fences].map(([id, coords]) => ({ id, ...coords })));
  });
}

// Matches what the phone is watching for to the user's tasks. Never prompts.
export function syncArrivals(): Promise<void> {
  if (!geofencesAvailable) return Promise.resolve();
  return syncInTurn(sync).catch((err) => console.error("arrivals: couldn't sync", err));
}

// Whether the last sync set a reminder up for this task.
export async function isWatchingFor(taskId: string): Promise<boolean> {
  return (await readReminders()).some((r) => r.id === taskId);
}

// Leaves out any finished, deleted or changed since the last sync. Without a
// signal they're all kept: a needless reminder beats a missing one.
async function stillWanted(reminders: Reminder[]): Promise<Reminder[]> {
  try {
    const ids = reminders.map((r) => r.id);
    const { data, error } = await withTimeout(
      Promise.resolve(
        supabase
          .from("tasks")
          .select("id")
          .in("id", ids)
          .eq("is_completed", false)
          .eq("remind_on_arrival", true)
          .is("arrival_reminded_at", null)
      ),
      CHECK_TIMEOUT_MS
    );
    // Signed out for the moment looks the same as every task being gone.
    if (error || !data || data.length === 0) {
      const { data: auth } = await supabase.auth.getSession();
      return error || !data || !auth.session ? reminders : [];
    }
    const open = new Set(data.map((row) => row.id as string));
    return reminders.filter((r) => open.has(r.id));
  } catch {
    return reminders;
  }
}

async function handleReport(fenceId: string, isInside: boolean): Promise<void> {
  const inside = await readInside();
  const wasInside = inside[fenceId];
  if (wasInside !== isInside) await save(INSIDE_KEY, { ...inside, [fenceId]: isInside });
  // Only coming from outside is arriving. A task added while already there waits
  // for the next time.
  if (!isInside || wasInside !== false) return;

  const now = new Date();
  const shown = await readShown();
  const due = (await readReminders()).filter((r) => r.fenceId === fenceId && !shown[r.id] && isDueBy(r.datetime, now));
  if (due.length === 0) return;

  const justShown: string[] = [];
  for (const reminder of await stillWanted(due)) {
    if (!(await notifyArrived(reminder))) continue;
    shown[reminder.id] = now.toISOString();
    await save(SHOWN_KEY, shown);
    justShown.push(reminder.id);
  }
  // Once they're all up. Any that don't get through are sent by the next sync.
  await withTimeout(Promise.all(justShown.map((id) => report(id, shown[id]))), CHECK_TIMEOUT_MS).catch(() => {});
}

onArrivalFence((id, isInside) => inTurn(() => handleReport(id, isInside)));

// After the user asks for a reminder: gets the permissions it needs, then starts
// watching. What's missing is shown beside the switch (ArrivalReminder.tsx).
export async function setUpArrival(): Promise<void> {
  if (!geofencesAvailable) return;
  try {
    await ensureNotificationPermission();
    await requestAlwaysAccess();
  } catch (err) {
    console.error("arrivals: couldn't ask for access", err);
  }
  // Not waited for: it can be slow, and it's tried again as the app closes.
  syncArrivals();
}

// Lets a reminder that has been shown be shown again.
export function rearmArrival(taskId: string): Promise<void> {
  return inTurn(async () => {
    const { [taskId]: _, ...rest } = await readShown();
    await save(SHOWN_KEY, rest);
  });
}

// For signing out.
export async function stopArrivals(): Promise<void> {
  if (!geofencesAvailable) return;
  await inTurn(async () => {
    await AsyncStorage.multiRemove([REMINDERS_KEY, INSIDE_KEY, SHOWN_KEY]);
    await setArrivalFences([]);
  }).catch((err) => console.error("arrivals: couldn't stop", err));
}
