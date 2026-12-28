import { departureVerdict } from "./departureTiming";
import type { PuzzleSettings } from "./puzzle";
import { supabase } from "./supabase";

// How many rows the database returns at once.
const PAGE = 1000;

type Query = (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>;

async function allRows<T>(query: Query): Promise<T[] | null> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) return null;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

// When each puzzle piece in [start, end) was earned: a task ticked off, a habit
// check-in, or leaving on time. Null if any of them can't be read.
export async function fetchPieceTimes(start: Date, end: Date): Promise<string[] | null> {
  const from = start.toISOString();
  const to = end.toISOString();
  const [tasks, checkins, departures] = await Promise.all([
    allRows<{ completed_at: string }>((a, b) =>
      supabase
        .from("tasks")
        .select("completed_at")
        .eq("type", "task")
        .eq("is_completed", true)
        .gte("completed_at", from)
        .lt("completed_at", to)
        .order("completed_at")
        .order("id")
        .range(a, b)
    ),
    allRows<{ completed_at: string }>((a, b) =>
      supabase
        .from("habit_checkins")
        .select("completed_at")
        .gte("completed_at", from)
        .lt("completed_at", to)
        .order("completed_at")
        .order("id")
        .range(a, b)
    ),
    allRows<{ leaving_by: string; left_at: string }>((a, b) =>
      supabase
        .from("departures")
        .select("leaving_by, left_at")
        .gte("left_at", from)
        .lt("left_at", to)
        .order("left_at")
        .order("id")
        .range(a, b)
    ),
  ]);
  if (!tasks || !checkins || !departures) return null;
  return [
    ...tasks.map((t) => t.completed_at),
    ...checkins.map((c) => c.completed_at),
    ...departures
      .filter((d) => departureVerdict(new Date(d.leaving_by), new Date(d.left_at)) !== "late")
      .map((d) => d.left_at),
  ];
}

// Returns an error message, or null.
export async function savePuzzleSettings(settings: PuzzleSettings): Promise<string | null> {
  try {
    const { error } = await supabase.auth.updateUser({ data: { puzzle: settings } });
    return error ? error.message : null;
  } catch (err) {
    return err instanceof Error ? err.message : "Please try again.";
  }
}
