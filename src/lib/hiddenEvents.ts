import { Alert, Platform } from "react-native";
import type { HiddenEvent } from "../../supabase/functions/_shared/googleCalendar";
import { linkKey, seriesKey, type ExternalEvent } from "./externalEvents";
import { supabase } from "./supabase";

// Removing a calendar event from Aidha. The calendar is never written to: the
// event is noted in hidden_events and left out from then on.

export interface RemovedEvent extends HiddenEvent {
  id: string;
}

const listeners = new Set<() => void>();

export function onHiddenEventsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function changed() {
  listeners.forEach((listener) => listener());
}

// Newest first. Empty if it can't be read - at worst a removed event shows again.
export async function fetchHiddenEvents(): Promise<RemovedEvent[]> {
  try {
    const { data, error } = await supabase
      .from("hidden_events")
      .select("id, event_key, whole_series, title, starts_at")
      .order("hidden_at", { ascending: false })
      .limit(1000);
    return error ? [] : ((data ?? []) as RemovedEvent[]);
  } catch {
    return [];
  }
}

// Resolves to an error message, or null once it's saved.
export async function hideEvent(event: HiddenEvent): Promise<string | null> {
  const { error } = await supabase
    .from("hidden_events")
    .upsert(event, { onConflict: "user_id,event_key", ignoreDuplicates: true });
  if (error) return error.message;
  changed();
  return null;
}

export async function restoreHiddenEvent(id: string): Promise<string | null> {
  const { error } = await supabase.from("hidden_events").delete().eq("id", id);
  if (error) return error.message;
  changed();
  return null;
}

export type RemovalChoice = "one" | "series";

// Asks first. A repeating event can go just this once or altogether. Null means
// the user backed out.
export function askToRemove(title: string, repeats: boolean): Promise<RemovalChoice | null> {
  const message = `"${title}" stays in your Google or Apple calendar. Only Aidha stops showing it.`;
  if (Platform.OS === "web") return Promise.resolve(window.confirm(message) ? "one" : null);

  return new Promise((resolve) => {
    Alert.alert("Remove from Aidha?", message, [
      ...(repeats
        ? [
            { text: "Just this one", style: "destructive" as const, onPress: () => resolve("one") },
            { text: "Every repeat", style: "destructive" as const, onPress: () => resolve("series") },
          ]
        : [{ text: "Remove", style: "destructive" as const, onPress: () => resolve("one") }]),
      { text: "Cancel", style: "cancel" as const, onPress: () => resolve(null) },
    ]);
  });
}

export function hiddenEntry(event: ExternalEvent, choice: RemovalChoice): HiddenEvent {
  const series = choice === "series" ? seriesKey(event) : null;
  return {
    event_key: series ?? linkKey(event),
    whole_series: series !== null,
    title: event.title,
    starts_at: event.start,
  };
}

// The press-and-hold shortcut on a calendar event in a list or the day view.
export async function removeEventFromAidha(event: ExternalEvent): Promise<void> {
  const choice = await askToRemove(event.title, event.recurring);
  if (!choice) return;
  const error = await hideEvent(hiddenEntry(event, choice));
  if (error) Alert.alert("Couldn't remove it", error);
}
