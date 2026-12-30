import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { useAccomplishments } from "./AccomplishmentsContext";
import { departureFor, fetchDeparturesFor, recordDeparture } from "./departures";
import { dismissDepartureCard } from "./liveActivity";
import type { DepartureRow } from "../types/departure";
import type { TaskRow } from "../types/task";

// Which of `tasks` the user has already left for, and the "I left!" action.
export function useDepartures(tasks: TaskRow[]) {
  const { recordLeft } = useAccomplishments();
  // Null until read, and if it can't be: "I left!" then isn't offered, since it
  // couldn't be saved either.
  const [departures, setDepartures] = useState<DepartureRow[] | null>(null);
  const [leavingId, setLeavingId] = useState<string | null>(null);
  // A ref as well, so a second tap is ignored even before the button redraws.
  const isSaving = useRef(false);
  const loadId = useRef(0);

  // `tasks` is a new array after every load and change, which is when to look again.
  useEffect(() => {
    const id = ++loadId.current;
    fetchDeparturesFor(tasks).then((rows) => {
      if (id === loadId.current) setDepartures(rows);
    });
  }, [tasks]);

  const leave = useCallback(
    async (task: TaskRow) => {
      if (isSaving.current) return;
      isSaving.current = true;
      // Taken at the tap, so a slow connection can't make anyone late.
      const leftAt = new Date();
      setLeavingId(task.id);
      const { departure, error } = await recordDeparture(task, leftAt);
      setLeavingId(null);
      isSaving.current = false;
      if (error) {
        Alert.alert("Couldn't save that", error);
        return;
      }
      if (!departure) {
        const rows = await fetchDeparturesFor([task]);
        if (rows) setDepartures((prev) => [...(prev ?? []), ...rows]);
        return;
      }
      loadId.current += 1; // A read already under way would come back without it.
      setDepartures((prev) => [...(prev ?? []), departure]);
      recordLeft(departure, task);
      dismissDepartureCard(task.leaving_by);
    },
    [recordLeft]
  );

  return {
    isAvailable: departures !== null,
    leftFor: (task: TaskRow) => departureFor(task, departures ?? []),
    leave,
    leavingId,
  };
}
