import { useEffect } from "react";
import { AppState } from "react-native";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import { finishDueTimers, subscribeTimers } from "../lib/habitTimer";

// Draws nothing. Checks off habits whose timers ran out while the app was
// closed or in the background, wherever in the app the user comes back to.
export default function HabitTimerSweep() {
  const { refresh, recordHabitPiece } = useAccomplishments();

  useEffect(() => {
    finishDueTimers();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") finishDueTimers();
    });
    const unsubscribe = subscribeTimers((checkedOff) => {
      if (!checkedOff) return;
      refresh();
      recordHabitPiece(checkedOff);
    });
    return () => {
      subscription.remove();
      unsubscribe();
    };
  }, [refresh, recordHabitPiece]);

  return null;
}
