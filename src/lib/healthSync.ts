import { addCheckins, fetchHabitCheckins, fetchHabits, saveHealthProgress } from "./habitsApi";
import { healthAvailable, readHealthDays, requestHealthAccess } from "./health";
import { applyHealthData, daysAgo, HEALTH_HISTORY_DAYS, HEALTH_LOOKBACK_DAYS, needsHistory } from "./healthHabits";

let queue: Promise<boolean> = Promise.resolve(false);

async function sync(): Promise<boolean> {
  const { data: habits } = await fetchHabits();
  const linked = (habits ?? []).filter((h) => h.health_metric);
  if (linked.length === 0) return false;

  const now = new Date();
  const importing = linked.some((h) => needsHistory(h, now));
  const since = daysAgo(now, importing ? HEALTH_HISTORY_DAYS : HEALTH_LOOKBACK_DAYS);
  const checkins = await fetchHabitCheckins(since);
  if (!checkins) return false;

  await requestHealthAccess(linked.map((h) => h.health_metric!));
  return applyHealthData(linked, checkins, now, {
    read: readHealthDays,
    addCheckins: async (habitId, times) => !(await addCheckins(habitId, times)),
    saveProgress: saveHealthProgress,
  });
}

// Checks off habits from Apple Health; true if any were. Runs one at a time and
// reads everything fresh, so two screens asking at once can't check a day twice.
export function syncHealthHabits(): Promise<boolean> {
  if (!healthAvailable()) return Promise.resolve(false);
  queue = queue.then(sync).catch(() => false);
  return queue;
}
