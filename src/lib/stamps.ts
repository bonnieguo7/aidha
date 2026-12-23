import { DEPARTURE_BUFFER_MINUTES } from "./constants";

// The stamp album's rules: which stamp something earns and what its postmark
// says. Stamps aren't stored - they're worked out from what was completed, so
// undoing a task takes its stamp away and old days already have theirs.

export type StampKind =
  | "gym"
  | "clean"
  | "laundry"
  | "errand"
  | "email"
  | "call"
  | "study"
  | "health"
  | "cook"
  | "money"
  | "selfcare"
  | "social"
  | "general"
  | "left";

export type Verdict = "onTime" | "close" | "late";

export interface Stamp {
  id: string;
  kind: StampKind;
  title: string;
  // When it was earned.
  at: string;
  // Only on "I left!" stamps.
  verdict?: Verdict;
}

// First match wins, so the order matters: how something gets done comes before
// what it's about ("email the gym" is an email), and narrow topics come before
// broad ones ("wash my face" before "wash the dishes").
const RULES: [StampKind, RegExp][] = [
  ["email", /\b(e-?mails?|inbox|reply|respond|dms?)\b/],
  ["call", /\b(call|phone|ring|facetime|text|voicemail)\b/],
  ["laundry", /\b(laundry|dry clean(ing|ers?)?|iron|fold(ing)? (the )?clothes|wash (my |the )?(clothes|sheets|bedding|towels))\b/],
  ["money", /\b(pay|bills?|rent|invoices?|tax(es)?|budget|bank|refund|venmo|expenses?)\b/],
  ["selfcare", /\b(skin ?care|face|facial|nails?|manicure|pedicure|hair|haircut|shower|journal(ing)?|meditat(e|ion|ing)|self[- ]?care|sleep|bed by|lashes|brows|massage)\b/],
  ["health", /\b(doctor|dentist|dermatologist|therap(y|ist)|vitamins?|meds?|medication|medicine|pills?|prescription|pharmacy|check-?up|vaccine|drink( more)? water|hydrate|stretch(ing)?)\b/],
  ["gym", /\b(gym|work ?outs?|exercise|run|running|jog|walk|hike|yoga|pilates|barre|lift(ing)?|swim|spin class|dance|tennis|steps|cardio)\b/],
  ["social", /\b(birthday|party|friends?|brunch|date night|gifts?|presents?|hang ?out|(dinner|lunch|coffee|drinks) with|visit|rsvp)\b/],
  ["errand", /\b(buy|shop(ping)?|grocer(y|ies)|pick up|drop off|return|post office|mail|packages?|store|target|costco|errands?|order|renew)\b/],
  ["cook", /\b(cook(ing)?|dinner|lunch|breakfast|meal ?prep|bak(e|ing)|recipe)\b/],
  ["study", /\b(study(ing)?|read(ing)?|homework|essay|assignments?|class|lecture|exam|quiz|slides|presentation|report|thesis|notes|practice|interview|resume|applications?|apply)\b/],
  ["clean", /\b(clean(ing)?|tidy|dishes|dishwasher|vacuum|mop|dust|sweep|trash|garbage|recycling|declutter|organi[sz]e|make (my |the )?bed|wash|bathroom|kitchen)\b/],
];

export function stampKindFor(title: string): StampKind {
  const text = title.toLowerCase();
  return RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? "general";
}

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

const VERDICT_INK: Record<Verdict, string> = { onTime: "ON TIME", close: "CLOSE", late: "LATE" };

// "8:42 AM" in the device's own format.
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

// The two short lines inside the postmark: the date, or for "I left!" the time
// and how it went.
export function postmarkLines(stamp: Stamp): [string, string] {
  const at = new Date(stamp.at);
  if (stamp.verdict) {
    // Without AM/PM, which wouldn't fit.
    return [clockTime(stamp.at).replace(/\s?[AP]\.?M\.?$/i, ""), VERDICT_INK[stamp.verdict]];
  }
  return [at.toLocaleDateString(undefined, { month: "short" }).toUpperCase(), String(at.getDate())];
}

// A small tilt that stays the same for a given stamp, so a page looks stuck in
// by hand without shuffling each time it opens. Between -max and max degrees.
export function tiltFor(id: string, max: number): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return ((hash % 101) / 50 - 1) * max;
}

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
