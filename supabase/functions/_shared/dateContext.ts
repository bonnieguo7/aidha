// Spells out the user's current date for the model: which weekday it is, and
// the dates of the next two weeks. Without this the model has to work out
// weekdays itself from a bare "2026-11-28T13:25:00" and gets them wrong (on a
// Saturday, "friday" came out as the next Saturday, "Monday" a week late).
//
// All arithmetic is on the wall-clock fields as UTC, so the server's own
// timezone can't shift a day.

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function parseDate(localIso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(localIso);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

// "Saturday, November 28, 2026", or null for an unreadable date.
export function describeToday(localIso: string): string | null {
  const d = parseDate(localIso);
  if (!d) return null;
  return `${WEEKDAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

// What each weekday name means when changing a task, spelled out so the model
// only has to look it up: '"Friday" = 2027-01-01, "next Friday" = 2027-01-01'.
// A bare name is the next one after today; "next" skips a day that's only one
// or two days off, where people would say "tomorrow" or just the name.
export function weekdayMeanings(localIso: string): string[] {
  const start = parseDate(localIso);
  if (!start) return [];
  return Array.from({ length: 7 }, (_, i) => {
    const days = i + 1;
    const bare = new Date(start.getTime() + days * 86_400_000);
    const next = new Date(bare.getTime() + (days <= 2 ? 7 * 86_400_000 : 0));
    const name = WEEKDAYS[bare.getUTCDay()];
    return `"${name}" = ${isoDate(bare)}, "next ${name}" = ${isoDate(next)}`;
  });
}

// One line per day from today: "Saturday 2026-11-28 (today)", "Sunday
// 2026-11-29 (tomorrow)", "Monday 2026-11-30", ...
export function upcomingDays(localIso: string, count = 14): string[] {
  const start = parseDate(localIso);
  if (!start) return [];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start.getTime() + i * 86_400_000);
    const tag = i === 0 ? " (today)" : i === 1 ? " (tomorrow)" : "";
    return `${WEEKDAYS[d.getUTCDay()]} ${isoDate(d)}${tag}`;
  });
}
