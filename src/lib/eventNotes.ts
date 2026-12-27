import { supabase } from "./supabase";

// Notes on a calendar event Aidha only reads, by the event's key (see linkKey).

export async function fetchEventNotes(key: string): Promise<{ notes: string; error: string | null }> {
  const { data, error } = await supabase.from("event_notes").select("notes").eq("event_key", key).maybeSingle();
  return { notes: data?.notes ?? "", error: error?.message ?? null };
}

// Empty notes remove the row. Resolves to an error message, or null once saved.
export async function saveEventNotes(key: string, notes: string): Promise<string | null> {
  const { error } = notes
    ? await supabase
        .from("event_notes")
        .upsert({ event_key: key, notes, updated_at: new Date().toISOString() }, { onConflict: "user_id,event_key" })
    : await supabase.from("event_notes").delete().eq("event_key", key);
  return error?.message ?? null;
}
