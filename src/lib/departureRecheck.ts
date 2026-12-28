import { departureFor, fetchDeparturesFor } from "./departures";
import type { Coords } from "./geocoding";
import { wantsLeavingBy } from "./leavingBy";
import { notifyLeaveNow } from "./notifications";
import { updateDepartureForTask } from "./scheduleDeparture";
import { canLeave } from "./departureTiming";
import { supabase } from "./supabase";
import type { TaskRow } from "../types/task";

// Works out new "leaving by" times after the user has moved. departureFence.ts
// decides when that is.

const HOUR_MS = 3600_000;
const HORIZON_HOURS = 24;
// iOS gives a woken app only seconds, and each one takes several requests.
const MAX_TASKS = 3;

const EARTH_RADIUS_METERS = 6_371_000;

export function distanceMeters(a: Coords, b: Coords): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

// The next few outings within a day, soonest first. The very next one always
// counts, however far off: the user may not move again before it.
export function tasksToRecheck(tasks: TaskRow[], now: Date): TaskRow[] {
  const horizon = now.getTime() + HORIZON_HOURS * HOUR_MS;
  const startsAt = (t: TaskRow) => new Date(t.datetime!).getTime();
  return tasks
    .filter((t) => !t.is_completed && wantsLeavingBy(t) && startsAt(t) > now.getTime())
    .sort((a, b) => startsAt(a) - startsAt(b))
    .filter((t, i) => i === 0 || startsAt(t) <= horizon)
    .slice(0, MAX_TASKS);
}

// Whether the user has already been told to leave, or looks to be on the way:
// it's about time to go and they've got closer. A new time worked out from
// halfway there would only remind them again.
export function isUnderway(task: TaskRow, from: Coords | null, to: Coords, now: Date): boolean {
  if (!task.leaving_by) return false;
  if (new Date(task.leaving_by) <= now) return true;
  if (!from || task.latitude === null || task.longitude === null) return false;
  if (!canLeave(task.leaving_by, task.datetime, now)) return false;
  const destination = { latitude: task.latitude, longitude: task.longitude };
  return distanceMeters(to, destination) < distanceMeters(from, destination);
}

// Recalculates the coming "leaving by" times from `to`. `from` is where the user
// was before, if known.
export async function recheckDepartures(from: Coords | null, to: Coords): Promise<void> {
  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("is_completed", false)
    .not("location_raw_text", "is", null)
    .gt("datetime", new Date().toISOString())
    .order("datetime", { ascending: true })
    // More than are rechecked, as some may not need a time to leave.
    .limit(20);
  if (error) return;

  const tasks = tasksToRecheck((data ?? []) as TaskRow[], new Date());
  const departures = (await fetchDeparturesFor(tasks)) ?? [];
  for (const task of tasks) {
    if (departureFor(task, departures) || isUnderway(task, from, to, new Date())) continue;
    const updated = await updateDepartureForTask(task, to, { isRecheck: true });
    // Now further away than there's time for. The scheduled reminder was
    // replaced, and one can't be scheduled in the past, so say so right away.
    if (updated !== task && updated.leaving_by && new Date(updated.leaving_by) <= new Date()) {
      await notifyLeaveNow(updated);
    }
  }
}
