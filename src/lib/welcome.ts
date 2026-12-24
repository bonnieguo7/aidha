// The short setup a new account is walked through once. Whether it's been seen
// is kept on the account, so it doesn't repeat on another phone.
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase";

// Accounts made before the welcome existed are already set up.
export const WELCOME_SINCE = "2026-12-24T20:00:00Z";

export function needsWelcome(user: Pick<User, "created_at" | "user_metadata">): boolean {
  return !user.user_metadata?.welcomed && Date.parse(user.created_at) >= Date.parse(WELCOME_SINCE);
}

// If this can't be saved (offline), the welcome shows again next time.
export async function markWelcomed(): Promise<void> {
  try {
    await supabase.auth.updateUser({ data: { welcomed: true } });
  } catch (err) {
    console.warn("welcome: couldn't save", err);
  }
}
