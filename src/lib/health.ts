import { Platform, TurboModuleRegistry } from "react-native";
import { dayKey } from "./habits";
import { coveredHours, sleepWindow } from "./healthHabits";
import type { HealthMetric } from "../types/habit";

// Reading Apple Health. Aidha only reads, and what it reads stays on the phone:
// the only thing saved is that a habit was checked off.

type HealthKit = typeof import("@kingstinct/react-native-healthkit");

let loaded: HealthKit | null | undefined;

// Null on Android, on a device without Health, and in a build made before this
// was added. The library is only required once its native side is known to be
// there, because requiring it without that crashes.
function healthKit(): HealthKit | null {
  if (loaded !== undefined) return loaded;
  loaded = null;
  if (Platform.OS !== "ios" || !TurboModuleRegistry.get("NitroModules")) return loaded;
  try {
    const library: HealthKit = require("@kingstinct/react-native-healthkit");
    if (library.isHealthDataAvailable()) loaded = library;
  } catch {
    // Left as unavailable.
  }
  return loaded;
}

export function healthAvailable(): boolean {
  return healthKit() !== null;
}

const READ_TYPES = {
  steps: "HKQuantityTypeIdentifierStepCount",
  exercise_minutes: "HKQuantityTypeIdentifierAppleExerciseTime",
  strength_workout: "HKWorkoutTypeIdentifier",
  sleep_hours: "HKCategoryTypeIdentifierSleepAnalysis",
} as const;

// Shows iOS's permission sheet for anything not asked about yet, and does
// nothing otherwise. iOS never says whether reading was allowed: a refusal just
// looks like there's no data.
export async function requestHealthAccess(metrics: HealthMetric[]): Promise<void> {
  const library = healthKit();
  if (!library || metrics.length === 0) return;
  try {
    await library.requestAuthorization({ toRead: [...new Set(metrics.map((m) => READ_TYPES[m]))] });
  } catch {
    // Reading will come back empty.
  }
}

// HealthKit's workout types for lifting (functional and traditional).
const STRENGTH_WORKOUTS: number[] = [20, 50];
// Its sleep values that mean asleep - not merely in bed, or awake.
const ASLEEP: number[] = [1, 3, 4, 5];

// Daily totals for a metric from `from` to `to`, keyed by dayKey: steps,
// minutes, workouts or hours. Days with nothing may be missing. Null if Health
// can't be read.
export async function readHealthDays(metric: HealthMetric, from: Date, to: Date): Promise<Map<string, number> | null> {
  const library = healthKit();
  if (!library) return null;
  const startDate = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const endDate = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1);
  const theseDays = { date: { startDate, endDate, strictStartDate: true } };
  const totals = new Map<string, number>();

  try {
    if (metric === "sleep_hours") {
      const samples = await library.queryCategorySamples("HKCategoryTypeIdentifierSleepAnalysis", {
        limit: -1,
        filter: { date: { startDate: sleepWindow(from).start, endDate: sleepWindow(to).end } },
      });
      const asleep = samples
        .filter((s) => ASLEEP.includes(s.value as number))
        .map((s) => ({ start: new Date(s.startDate), end: new Date(s.endDate) }));
      for (let day = startDate; day < endDate; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
        totals.set(dayKey(day), coveredHours(asleep, sleepWindow(day)));
      }
    } else if (metric === "strength_workout") {
      const workouts = await library.queryWorkoutSamples({ limit: -1, filter: theseDays });
      for (const w of workouts) {
        if (!STRENGTH_WORKOUTS.includes(w.workoutActivityType as number)) continue;
        const key = dayKey(new Date(w.startDate));
        totals.set(key, (totals.get(key) ?? 0) + 1);
      }
    } else {
      const identifier =
        metric === "steps" ? "HKQuantityTypeIdentifierStepCount" : "HKQuantityTypeIdentifierAppleExerciseTime";
      // Health's own totals, which don't count the phone and watch twice.
      const results = await library.queryStatisticsCollectionForQuantity(
        identifier,
        ["cumulativeSum"],
        startDate,
        { day: 1 },
        { unit: metric === "steps" ? "count" : "min", filter: theseDays }
      );
      for (const r of results) {
        if (r.startDate) totals.set(dayKey(new Date(r.startDate)), r.sumQuantity?.quantity ?? 0);
      }
    }
    return totals;
  } catch {
    return null;
  }
}

export async function readHealthDay(metric: HealthMetric, day: Date): Promise<number | null> {
  const totals = await readHealthDays(metric, day, day);
  return totals ? totals.get(dayKey(day)) ?? 0 : null;
}
