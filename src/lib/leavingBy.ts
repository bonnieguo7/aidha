import { DEPARTURE_BUFFER_MINUTES } from "./constants";
import type { TaskRow } from "../types/task";

// Whether something needs a time to leave. A task to do on arriving doesn't: the
// user is going there anyway.
export function wantsLeavingBy(
  task: Pick<TaskRow, "type" | "location_raw_text" | "datetime" | "remind_on_arrival">
): task is TaskRow & { location_raw_text: string; datetime: string } {
  return Boolean(task.location_raw_text && task.datetime) && !(task.type === "task" && task.remind_on_arrival);
}

// Pure function: eventTime minus (travel time + departure buffer). Deliberately
// does no clamping against "now" - a past result just means the event itself is
// in the past, which is the caller's problem (e.g. whether to still schedule a
// notification), not this function's.
export function computeLeavingBy(eventTime: Date, travelDurationMinutes: number): Date {
  const totalMinutes = travelDurationMinutes + DEPARTURE_BUFFER_MINUTES;
  return new Date(eventTime.getTime() - totalMinutes * 60_000);
}
