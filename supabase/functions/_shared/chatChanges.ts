// Acting on existing items from the chat ("I cleaned my room", "paid rent",
// "move dinner to 8"). The app sends a short list of what the user has, each
// under a throwaway ref; the model answers with changes to those refs, which
// are checked here before the app ever sees them. No imports, so the app's
// tests can load it too.

export interface ContextItem {
  ref: string;
  type: "task" | "event";
  title: string;
  // Local "YYYY-MM-DDTHH:mm", or null for no date.
  when: string | null;
  repeats: boolean;
}

export interface ContextHabit {
  ref: string;
  title: string;
  cadence: "daily" | "weekly" | "monthly";
  // Check-ins so far in the current period, and the goal.
  done: number;
  target: number;
}

export interface ChatContext {
  items: ContextItem[];
  habits: ContextHabit[];
}

export type ChatChange =
  | { action: "complete"; ref: string }
  // `date` is the local "YYYY-MM-DD" the habit was done on.
  | { action: "check_in"; ref: string; date: string }
  // `datetime` is the new local "YYYY-MM-DDTHH:mm:ss".
  | { action: "reschedule"; ref: string; datetime: string }
  | { action: "rename"; ref: string; title: string };

const PERIOD = { daily: "today", weekly: "this week", monthly: "this month" } as const;

export function describeContext(context: ChatContext): string {
  const items = context.items.map(
    (i) => `${i.ref} | ${i.type} | ${i.title} | ${i.when ? i.when.replace("T", " ") : "no date"}${i.repeats ? " | repeats" : ""}`
  );
  const habits = context.habits.map((h) => `${h.ref} | ${h.title} | ${h.done} of ${h.target} ${PERIOD[h.cadence]}`);
  return [
    "Open tasks and events (ref | kind | title | local date and time):",
    ...(items.length > 0 ? items : ["(none)"]),
    "",
    "Habits (ref | title | progress):",
    ...(habits.length > 0 ? habits : ["(none)"]),
  ].join("\n");
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^(\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d)(:[0-5]\d)?(Z|[+-]\d{2}:?\d{2})?$/;
// How far back a habit can be checked off from chat.
const MAX_BACKFILL_DAYS = 365;

function isRealDate(date: string): boolean {
  if (!DATE.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(date);
}

// Keeps only changes that make sense: a ref that exists, an action that fits
// that kind of thing, and a usable date. Anything else is dropped rather than
// guessed at, and the same change isn't listed twice.
export function validateChanges(raw: unknown, context: ChatContext, today: string): ChatChange[] {
  if (!Array.isArray(raw)) return [];
  const items = new Set(context.items.map((i) => i.ref));
  const habits = new Set(context.habits.map((h) => h.ref));
  const earliest = new Date(Date.parse(`${today}T00:00:00Z`) - MAX_BACKFILL_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const seen = new Set<string>();
  const changes: ChatChange[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { action, ref, date, datetime, title } = entry as Record<string, unknown>;
    if (typeof ref !== "string") continue;

    let change: ChatChange | null = null;
    if (action === "complete" && items.has(ref)) {
      change = { action, ref };
    } else if (action === "check_in" && habits.has(ref)) {
      const day = typeof date === "string" && date ? date : today;
      if (isRealDate(day) && day <= today && day >= earliest) change = { action, ref, date: day };
    } else if (action === "reschedule" && items.has(ref) && typeof datetime === "string") {
      const match = DATETIME.exec(datetime);
      if (match && isRealDate(match[1].slice(0, 10))) change = { action, ref, datetime: `${match[1]}:00` };
    } else if (action === "rename" && items.has(ref) && typeof title === "string") {
      const name = title.trim().slice(0, 200);
      if (name && name !== context.items.find((i) => i.ref === ref)!.title) change = { action, ref, title: name };
    }
    if (!change) continue;

    const key = JSON.stringify(change);
    if (seen.has(key)) continue;
    seen.add(key);
    changes.push(change);
  }
  return changes;
}
