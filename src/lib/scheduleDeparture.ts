import type { Coords } from "./geocoding";
import { geocodeLocation, type GeocodeResult } from "./geocoding";
import { reverseGeocodeLabel } from "./locationPermission";
import { cancelNotification, scheduleLeavingNotification } from "./notifications";
import { computeLeavingBy, wantsLeavingBy } from "./leavingBy";
import { shouldRestartLiveActivity } from "./liveActivityRestart";
import { fetchSavedPlaces, findSavedPlace } from "./savedPlaces";
import { supabase } from "./supabase";
import { syncDueNotification } from "./syncDueNotification";
import { selectTravelRoute } from "./travelTime";
import type { TaskRow } from "../types/task";

const CLEARED_DEPARTURE_FIELDS = {
  latitude: null,
  longitude: null,
  resolved_address: null,
  departure_origin_label: null,
  travel_duration_minutes: null,
  travel_directions_summary: null,
  leaving_by: null,
  leaving_notification_id: null,
  leaving_by_error: false,
};

function hasDepartureData(task: TaskRow): boolean {
  return (
    task.latitude !== null ||
    task.longitude !== null ||
    task.resolved_address !== null ||
    task.departure_origin_label !== null ||
    task.travel_duration_minutes !== null ||
    task.travel_directions_summary !== null ||
    task.leaving_by !== null ||
    task.leaving_notification_id !== null ||
    task.leaving_by_error
  );
}

async function applyPatch(task: TaskRow, patch: Record<string, unknown>): Promise<TaskRow> {
  const { data, error } = await supabase.from("tasks").update(patch).eq("id", task.id).select().single();
  if (error || !data) {
    // Previously silent - a failed write here (e.g. a column the DB doesn't
    // have yet because a migration wasn't pushed) would just hand back the
    // unchanged task with zero indication anything went wrong. Logging it
    // makes that visible in Metro/device logs instead of a mystery revert.
    console.error("scheduleDeparture: failed to save departure fields", error);
    return task;
  }
  return data as TaskRow;
}

// The user's own places ("work", "the gym") come first; anything else is looked up.
async function findPlace(text: string, userLocation: Coords): Promise<GeocodeResult | null> {
  const saved = findSavedPlace(text, (await fetchSavedPlaces()) ?? []);
  if (saved) return { latitude: saved.latitude, longitude: saved.longitude, formattedAddress: saved.address };
  return geocodeLocation(text, userLocation);
}

// Reschedules an existing "time to leave" notification at the same time, with the
// task's current text - for edits that change what the reminder says (its notes)
// but not when it should fire, so travel time isn't looked up again.
export async function refreshLeavingNotification(task: TaskRow): Promise<TaskRow> {
  if (!task.leaving_by) return task;
  const leavingBy = new Date(task.leaving_by);
  if (Number.isNaN(leavingBy.getTime())) return task;

  await cancelNotification(task.leaving_notification_id);
  const notificationId = await scheduleLeavingNotification(task, leavingBy);
  if (notificationId === task.leaving_notification_id) return task;
  return applyPatch(task, { leaving_notification_id: notificationId });
}

// computeDeparture, then keeps the start-time reminder in step: an event drops
// it on getting a "time to leave" reminder, and gets it back on losing that one.
export async function updateDepartureForTask(
  task: TaskRow,
  userLocation: Coords,
  options: { isRecheck?: boolean } = {}
): Promise<TaskRow> {
  const updated = await computeDeparture(task, userLocation, options);
  const hadOne = Boolean(task.leaving_notification_id);
  const hasOne = Boolean(updated.leaving_notification_id);
  return updated.type === "event" && hadOne !== hasOne ? syncDueNotification(updated) : updated;
}

// Recomputes (or clears) a task's "leaving by" departure reminder: geocodes the
// location, estimates travel time, derives leavingBy, and (re)schedules the local
// notification - never leaving an orphaned one behind. Safe to call after any
// edit; it's a cheap no-op write when there's nothing to compute and nothing
// previously computed to clear.
//
// `isRecheck` is for updating a time in the background, where requests often
// fail and nobody is looking: a failure then leaves the task and its reminder as
// they were, and the place already found is kept rather than looked up again.
async function computeDeparture(
  task: TaskRow,
  userLocation: Coords,
  { isRecheck = false }: { isRecheck?: boolean } = {}
): Promise<TaskRow> {
  if (!wantsLeavingBy(task)) {
    await cancelNotification(task.leaving_notification_id);
    if (!hasDepartureData(task)) return task;
    // An arrival reminder still needs to know where the place is.
    const { latitude, longitude, resolved_address } = task;
    const keep = task.remind_on_arrival && task.location_raw_text ? { latitude, longitude, resolved_address } : {};
    return applyPatch(task, { ...CLEARED_DEPARTURE_FIELDS, ...keep });
  }

  const destination =
    isRecheck && task.latitude !== null && task.longitude !== null
      ? { latitude: task.latitude, longitude: task.longitude, formattedAddress: task.resolved_address }
      : await findPlace(task.location_raw_text, userLocation);
  if (!destination) {
    if (isRecheck) return task;
    await cancelNotification(task.leaving_notification_id);
    return applyPatch(task, { ...CLEARED_DEPARTURE_FIELDS, leaving_by_error: true });
  }

  const eventTime = new Date(task.datetime);
  const travelResult = await selectTravelRoute(userLocation, destination, eventTime, task.travel_mode);
  if (travelResult === null) {
    if (isRecheck) return task;
    await cancelNotification(task.leaving_notification_id);
    return applyPatch(task, {
      latitude: destination.latitude,
      longitude: destination.longitude,
      resolved_address: destination.formattedAddress,
      travel_duration_minutes: null,
      travel_directions_summary: null,
      leaving_by: null,
      leaving_notification_id: null,
      leaving_by_error: true,
    });
  }

  const { durationMinutes: travelDurationMinutes, directionsSummary } = travelResult;
  const leavingBy = computeLeavingBy(eventTime, travelDurationMinutes);
  const originLabel = await reverseGeocodeLabel(userLocation);

  await cancelNotification(task.leaving_notification_id);
  const notificationId = await scheduleLeavingNotification(
    { ...task, travel_duration_minutes: travelDurationMinutes },
    leavingBy
  );

  // If the time moved far enough that the Live Activity already started for it
  // is for the wrong moment, let the server start a fresh one when the new time
  // comes within range.
  const restartLiveActivity = shouldRestartLiveActivity({
    startedAt: task.live_activity_started_at ?? null,
    previousLeavingBy: task.leaving_by,
    newLeavingBy: leavingBy,
  });

  return applyPatch(task, {
    latitude: destination.latitude,
    longitude: destination.longitude,
    resolved_address: destination.formattedAddress,
    departure_origin_label: originLabel,
    travel_duration_minutes: travelDurationMinutes,
    travel_directions_summary: directionsSummary,
    leaving_by: leavingBy.toISOString(),
    leaving_notification_id: notificationId,
    leaving_by_error: false,
    ...(restartLiveActivity ? { live_activity_started_at: null } : {}),
  });
}
