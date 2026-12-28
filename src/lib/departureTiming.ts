import { DEPARTURE_BUFFER_MINUTES } from "./constants";

export type Verdict = "onTime" | "close" | "late";

// Leave-by times already include DEPARTURE_BUFFER_MINUTES of slack, so leaving
// within it still gets you there. Compared by the minute, as the app shows them:
// leaving at 8:42:40 for an 8:42 leave-by is on time.
export function departureVerdict(leavingBy: Date, leftAt: Date): Verdict {
  const minute = (d: Date) => Math.floor(d.getTime() / 60_000);
  const late = minute(leftAt) - minute(leavingBy);
  if (late <= 0) return "onTime";
  return late <= DEPARTURE_BUFFER_MINUTES ? "close" : "late";
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  onTime: "Right on time",
  close: "Cutting it close",
  late: "Fashionably late",
};

// "I left!" is offered from a while before the leave-by time (leaving early
// counts too) until a while after the start (so does leaving very late).
const OFFER_BEFORE_MINUTES = 30;
const OFFER_AFTER_START_MINUTES = 30;

export function canLeave(leavingBy: string | null, startsAt: string | null, now: Date): boolean {
  if (!leavingBy || !startsAt) return false;
  const from = new Date(leavingBy).getTime() - OFFER_BEFORE_MINUTES * 60_000;
  const to = new Date(startsAt).getTime() + OFFER_AFTER_START_MINUTES * 60_000;
  return now.getTime() >= from && now.getTime() <= to;
}
