// Writes the morning check-in message: what's on today, what needs doing, and
// the habits still open. Shared by the app (preview on the Profile screen) and
// the morning-digest server job, so what's previewed is what gets sent. It has
// no imports so both Metro and Deno can load it.
//
// All times here are the user's local wall clock as "YYYY-MM-DDTHH:mm"; each
// side converts from stored timestamps before calling in.

export interface DigestItem {
  type: "task" | "event";
  title: string;
  // Local "YYYY-MM-DDTHH:mm", or null for no date.
  when: string | null;
  leaveBy: string | null;
  location: string | null;
  priority: "high" | "normal" | "low" | null;
  // A "whenever" task: its date, if any, is a nudge rather than a fixed time.
  flexible: boolean;
  // An all-day calendar event: `when` is that day's midnight and isn't shown.
  allDay?: boolean;
}

export interface DigestHabit {
  title: string;
  cadence: "daily" | "weekly" | "monthly";
  target: number;
  // Local times of its check-ins.
  checkins: string[];
}

export interface DigestInput {
  // Local "YYYY-MM-DD" of the morning being written about.
  today: string;
  // Only items not yet completed.
  items: DigestItem[];
  habits: DigestHabit[];
  // How it opens; the app says something else when it's asked for later in the day.
  greeting?: string;
  // Left out first thing, when there's hardly been a chance to do any.
  includeHabits?: boolean;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MAX_LINES = 6;
const DAY_MS = 86_400_000;

// A calendar date as milliseconds at UTC midnight, so day arithmetic is exact.
function dayNumber(date: string): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
}

export function formatClock(when: string): string {
  const hour = Number(when.slice(11, 13));
  const minute = when.slice(14, 16);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}

function formatShortDate(date: string): string {
  const d = new Date(dayNumber(date));
  return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}`;
}

// --- Habits ----------------------------------------------------------------

function periodStart(cadence: DigestHabit["cadence"], day: number): number {
  const d = new Date(day);
  if (cadence === "monthly") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  if (cadence === "weekly") return day - ((d.getUTCDay() + 6) % 7) * DAY_MS;
  return day;
}

function shiftPeriod(cadence: DigestHabit["cadence"], start: number, by: 1 | -1): number {
  if (cadence === "monthly") {
    const d = new Date(start);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + by, 1);
  }
  return start + by * (cadence === "weekly" ? 7 : 1) * DAY_MS;
}

export interface HabitState {
  done: number;
  remaining: number;
  // Periods in a row the goal was met, not counting an unfinished current one.
  streak: number;
  // Days left in the current period, counting today.
  daysLeft: number;
}

export function habitState(habit: DigestHabit, today: string): HabitState {
  const days = habit.checkins.map((c) => dayNumber(c));
  const countFrom = (start: number) => {
    const end = shiftPeriod(habit.cadence, start, 1);
    return days.filter((d) => d >= start && d < end).length;
  };
  const now = dayNumber(today);
  const current = periodStart(habit.cadence, now);
  const done = countFrom(current);
  const met = done >= habit.target;

  let streak = met ? 1 : 0;
  for (let start = shiftPeriod(habit.cadence, current, -1); countFrom(start) >= habit.target; ) {
    streak += 1;
    start = shiftPeriod(habit.cadence, start, -1);
  }
  return {
    done: Math.min(done, habit.target),
    remaining: Math.max(0, habit.target - done),
    streak,
    daysLeft: Math.round((shiftPeriod(habit.cadence, current, 1) - now) / DAY_MS),
  };
}

function habitLine(habit: DigestHabit, state: HabitState): string {
  const notes: string[] = [];
  if (habit.cadence === "daily") {
    if (habit.target > 1) notes.push(`${state.done} of ${habit.target} today`);
  } else {
    const period = habit.cadence === "weekly" ? "week" : "month";
    notes.push(`${state.done} of ${habit.target} this ${period}`);
    // No spare days left: every remaining one is needed.
    if (state.daysLeft <= state.remaining) notes.push("needed today to stay on track");
  }
  const detail = notes.length > 0 ? ` (${notes.join(", ")})` : "";
  const streak = state.streak >= 2 ? ` 🔥 ${state.streak}` : "";
  return `${habit.title}${detail}${streak}`;
}

// --- Voice -----------------------------------------------------------------
// Which line is used depends only on the date (and how full the day is), so the
// preview matches what gets sent, and two days running don't read alike.

function rotate(lines: string[], day: number, shift = 0): string {
  return lines[(day / DAY_MS + shift) % lines.length];
}

const OPENERS = ["Good morning! ☀️", "Rise and shine! 🌤️", "Morning, superstar! ✨", "Hello, sunshine! 🌞", "Up and at 'em! ☕"];
// By getUTCDay(); days not listed use the ones above.
const DAY_OPENERS: Record<number, string[]> = {
  0: ["Happy Sunday! ☕", "Soft Sunday morning 🌤️"],
  1: ["New week, fresh start! 🌱", "Hello, Monday. Be nice. ☕"],
  5: ["Happy Friday! 🎉", "Friday at last! 🥳"],
  6: ["Happy Saturday! 🛋️", "Weekend mode: on 😎"],
};

// How the day looks, from how many events and tasks are on it.
const MOODS = {
  empty: [
    "Wide open day. Suspicious, but enjoy it.",
    "Nothing's chasing you today. Savor it.",
    "A blank page of a day. Nap, wander or get ahead: your call.",
    "Your schedule is empty and frankly thriving.",
  ],
  light: [
    "A light one. You've got this.",
    "Nice and manageable. You might even finish a coffee while it's hot.",
    "Not much on the docket. Lovely.",
    "Easy does it today.",
  ],
  steady: [
    "A solid day ahead, and a very doable one.",
    "Plenty going on, nothing you can't handle.",
    "A respectably productive day is on offer.",
    "Steady pace today and you'll cruise.",
  ],
  busy: [
    "Big day. One thing at a time.",
    "It's a full one. Deep breath, then go.",
    "Packed schedule! Future you says thanks in advance.",
    "Busy bee alert 🐝 Just start with the first one.",
  ],
};
const EVENTS_HEADINGS = ["📅 Coming up", "📅 Where you need to be", "📅 On the calendar"];
const NO_EVENTS = [
  "📅 Nothing on your calendar today.",
  "📅 Calendar's clear. Nowhere you have to be.",
  "📅 No events. The day is yours.",
];
const TODO_HEADINGS = ["✅ To do today", "✅ On your plate", "✅ Worth knocking out"];
const NO_TASKS = [
  "✅ No tasks due today.",
  "✅ Nothing due today. Gold star for past you.",
  "✅ Your to-do list is taking the day off.",
];
const OVERDUE_HEADINGS = ["⏰ Overdue", "⏰ Still waiting on you", "⏰ Carried over"];
const SIGN_OFFS = [
  "Go get 'em 💪",
  "You've got this 🙌",
  "I'm rooting for you 📣",
  "Make it a good one ✨",
  "Small steps still count 🌿",
];

function moodFor(count: number): string[] {
  if (count === 0) return MOODS.empty;
  if (count <= 2) return MOODS.light;
  return count <= 5 ? MOODS.steady : MOODS.busy;
}

// --- The message -----------------------------------------------------------

function section(heading: string, lines: string[]): string {
  const shown = lines.slice(0, MAX_LINES).map((line) => `• ${line}`);
  if (lines.length > MAX_LINES) shown.push(`…and ${lines.length - MAX_LINES} more`);
  return [heading, ...shown].join("\n");
}

const byWhen = (a: DigestItem, b: DigestItem) => (a.when ?? "9999").localeCompare(b.when ?? "9999");

function eventLine(item: DigestItem, today: string): string {
  // A found place is saved as "Name, street, town"; the name is enough here.
  const place = item.location && !/^\d/.test(item.location) ? item.location.split(",")[0].trim() : item.location;
  const where = place && !item.title.toLowerCase().includes(place.toLowerCase()) ? ` @ ${place}` : "";
  const leave = item.leaveBy?.startsWith(today) ? ` (leave by ${formatClock(item.leaveBy)})` : "";
  return `${item.allDay ? "All day:" : formatClock(item.when!)} ${item.title}${where}${leave}`;
}

// A `greeting` means it was asked for later in the day, so the remarks about the
// day ahead are left off.
export function composeMorningMessage({ today, items, habits, greeting, includeHabits = false }: DigestInput): string {
  const day = dayNumber(today);
  const date = new Date(day);
  const opener = greeting ?? rotate(DAY_OPENERS[date.getUTCDay()] ?? OPENERS, day);
  const parts = [`${opener} Here's ${WEEKDAYS[date.getUTCDay()]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}.`];

  const events = items.filter((i) => i.type === "event" && i.when?.startsWith(today)).sort(byWhen);
  parts.push(
    events.length > 0
      ? section(rotate(EVENTS_HEADINGS, day), events.map((e) => eventLine(e, today)))
      : rotate(NO_EVENTS, day)
  );

  const tasks = items.filter((i) => i.type === "task");
  const dayOf = (i: DigestItem) => i.when?.slice(0, 10) ?? null;
  // Due today, plus "whenever" tasks whose nudge date has arrived or passed.
  const dueToday = tasks
    .filter((t) => (dayOf(t) === today) || (t.flexible && dayOf(t) !== null && dayOf(t)! < today))
    .sort(byWhen);
  const overdue = tasks.filter((t) => !t.flexible && dayOf(t) !== null && dayOf(t)! < today).sort(byWhen);
  const important = tasks.filter((t) => t.priority === "high" && dayOf(t) === null);
  const listed = new Set([...dueToday, ...overdue, ...important]);
  const whenever = tasks.filter((t) => !listed.has(t) && (t.flexible || t.when === null)).length;

  const todo = [
    ...dueToday.map((t) => (!t.flexible && t.when ? `${formatClock(t.when)} ${t.title}` : t.title)),
    ...important.map((t) => `${t.title} (high priority)`),
  ];
  if (todo.length > 0) parts.push(section(rotate(TODO_HEADINGS, day, 1), todo));
  if (overdue.length > 0) {
    const lines = overdue.map((t) => `${t.title} (from ${formatShortDate(dayOf(t)!)})`);
    parts.push(section(rotate(OVERDUE_HEADINGS, day, 2), lines));
  }
  if (todo.length === 0 && overdue.length === 0) parts.push(rotate(NO_TASKS, day, 1));
  if (whenever > 0) {
    const n = `${whenever} ${whenever === 1 ? "task" : "tasks"}`;
    parts.push(
      rotate(
        [
          `Plus ${n} for whenever you have time.`,
          `Got a spare moment? ${n} for whenever, no rush.`,
          `Also on standby: ${n} for whenever.`,
        ],
        day
      )
    );
  }

  // With a long list, name the one to start on.
  const listedTasks = [...listed];
  const focus = listedTasks.find((t) => t.priority === "high") ?? overdue[0];
  if (!greeting && listedTasks.length >= 3 && focus) parts.push(`🎯 If you only do one thing: ${focus.title}.`);

  if (includeHabits && habits.length > 0) {
    const open = habits
      .map((habit) => ({ habit, state: habitState(habit, today) }))
      .filter(({ state }) => state.remaining > 0);
    parts.push(
      open.length > 0
        ? section("🔁 Habits", open.map(({ habit, state }) => habitLine(habit, state)))
        : "🔁 All your habits are done for now."
    );
  }

  if (!greeting) {
    parts.splice(1, 0, rotate(moodFor(events.length + listed.size), day));
    parts.push(rotate(SIGN_OFFS, day));
  }

  return parts.join("\n\n");
}

// --- Scheduling --------------------------------------------------------------

// A timestamp as the wall clock in `timeZone`: "YYYY-MM-DDTHH:mm". Throws for
// an unknown time zone.
export function toLocalWallClock(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

// The instant a local wall-clock time ("YYYY-MM-DDTHH:mm") happens in
// `timeZone`, as an ISO string - the inverse of toLocalWallClock. Used to turn
// "the start of the user's day" into a point in time.
export function zonedTimeToUtc(local: string, timeZone: string): string {
  const asUtc = Date.parse(`${local}:00Z`);
  const offset = (guess: number) =>
    Date.parse(`${toLocalWallClock(new Date(guess).toISOString(), timeZone)}:00Z`) - guess;
  // Two passes settle it, even on the hour a daylight-saving change lands.
  const first = asUtc - offset(asUtc);
  return new Date(asUtc - offset(first)).toISOString();
}

// How long after the chosen time a missed message is still worth writing. Past
// this (say the setting was switched on in the afternoon) it waits for tomorrow.
export const SEND_WINDOW_MINUTES = 180;

// Whether it's time to write today's message for someone whose chosen time is
// `sendTime` ("HH:MM") and whose local time is `localNow`.
export function isDigestDue(sendTime: string, localNow: string, alreadyWritten: boolean): boolean {
  if (alreadyWritten) return false;
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  const late = minutes(localNow.slice(11, 16)) - minutes(sendTime);
  return late >= 0 && late < SEND_WINDOW_MINUTES;
}
