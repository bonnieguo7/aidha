import { effectivePriority } from "./priority";
import { draftFromEvent, spansDays } from "./calendarCopy";
import { isInProgress } from "./duration";
import type { ExternalEvent } from "./externalEvents";
import type { TaskRow } from "../types/task";

export type HeroReason = "leaving" | "upcoming" | "now" | "overdue" | "priority";

export interface TodayGroups {
  hero: TaskRow | null;
  heroReason: HeroReason;
  overdueList: TaskRow[];
  laterTodayList: TaskRow[];
  noDateHighPriorityList: TaskRow[];
  flexibleList: TaskRow[];
}

// Calendar events that can be "Next up": ones with a time of day, as the drafts
// the edit screen opens. All-day and multi-day events have no moment to count
// down to.
export function calendarRows(events: ExternalEvent[]): TaskRow[] {
  return events.filter((e) => !e.allDay && !spansDays(e)).map(draftFromEvent);
}

// A leaving_by that's already passed is still the more urgent signal than the
// event's own start time - use it whenever it exists, not only while it's still
// in the future.
function startsAt(item: TaskRow): number {
  return new Date(item.leaving_by ?? item.datetime!).getTime();
}

// Groups today's open tasks/events into: one "next up" item to act on right
// now, an overdue backlog, the rest of today's dated items, undated items
// flagged high-priority, and undated flexible tasks (requires_downtime) that
// otherwise never surfaced anywhere - the "downtime detection" the schema was
// originally built for but never had a UI.
//
// `calendar` (see calendarRows) competes for "next up" only; the rest of the
// day's events have their own section on the screen.
export function buildTodayGroups(rows: TaskRow[], now: Date, calendar: TaskRow[] = []): TodayGroups {
  const startOfTomorrow = new Date(now);
  startOfTomorrow.setHours(24, 0, 0, 0);

  // requires_downtime is a hard override: a flexible task (e.g. "book a bus" -
  // whose datetime may just be a computed few-days-ahead nudge, not a fixed
  // moment) always routes to "When you have time" instead of the date/
  // priority-based sections below, whether or not it happens to have a date.
  // An event or task that has started but not yet ended (it has a duration) is
  // happening now - not overdue - so it's kept out of this list and shown with
  // the rest of today instead.
  const overdue = rows
    .filter((t) => !t.requires_downtime && t.datetime && new Date(t.datetime) < now && !isInProgress(t, now))
    .sort((a, b) => (a.datetime! < b.datetime! ? -1 : 1));

  const laterToday = rows
    .filter(
      (t) =>
        !t.requires_downtime &&
        t.datetime &&
        (isInProgress(t, now) || (new Date(t.datetime) >= now && new Date(t.datetime) < startOfTomorrow))
    )
    .sort((a, b) => startsAt(a) - startsAt(b));

  const noDateHighPriority = rows.filter((t) => !t.requires_downtime && !t.datetime && effectivePriority(t) === "high");

  const flexible = rows.filter((t) => t.requires_downtime);

  const nextEvent = calendar
    .filter((e) => isInProgress(e, now) || (new Date(e.datetime!) >= now && new Date(e.datetime!) < startOfTomorrow))
    .sort((a, b) => startsAt(a) - startsAt(b))[0];
  const nextItem = laterToday[0];
  const next = nextEvent && (!nextItem || startsAt(nextEvent) < startsAt(nextItem)) ? nextEvent : nextItem;

  let hero: TaskRow | null = null;
  let heroReason: HeroReason = "upcoming";
  if (next) {
    hero = next;
    // Even a leaving_by that's already passed is worth surfacing as "leaving"
    // - formatRelative collapses anything <= 1 minute (including negative,
    // i.e. already past) into "now", so the pill reads "Leave now" instead of
    // silently disappearing right when it matters most.
    heroReason = isInProgress(hero, now) ? "now" : hero.leaving_by ? "leaving" : "upcoming";
  } else if (overdue.length > 0) {
    hero = overdue[0];
    heroReason = "overdue";
  } else if (noDateHighPriority.length > 0) {
    hero = noDateHighPriority[0];
    heroReason = "priority";
  }

  return {
    hero,
    heroReason,
    overdueList: overdue.filter((t) => t.id !== hero?.id),
    laterTodayList: laterToday.filter((t) => t.id !== hero?.id),
    noDateHighPriorityList: noDateHighPriority.filter((t) => t.id !== hero?.id),
    // Flexible/whenever tasks are never selected as hero (see above), so no
    // exclusion needed here.
    flexibleList: flexible,
  };
}
