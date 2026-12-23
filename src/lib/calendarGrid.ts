export type CalendarMode = "week" | "month";

const at = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

// The Sunday-first week holding `day`.
export function weekDays(day: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => at(day, i - day.getDay()));
}

// The month holding `day`, padded with nulls so every row has 7 cells.
export function monthCells(day: Date): (Date | null)[] {
  const first = new Date(day.getFullYear(), day.getMonth(), 1);
  const count = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = Array(first.getDay()).fill(null);
  for (let i = 0; i < count; i++) cells.push(at(first, i));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

// Every day the calendar can show around `day`, in either size: its month,
// widened to whole weeks.
export function visibleRange(day: Date): { from: Date; to: Date } {
  const first = new Date(day.getFullYear(), day.getMonth(), 1);
  const last = new Date(day.getFullYear(), day.getMonth() + 1, 0);
  return { from: at(first, -first.getDay()), to: at(last, 7 - last.getDay()) };
}

// One week or month on. A month lands on its 1st, so January 31 can't skip February.
export function step(day: Date, mode: CalendarMode, by: 1 | -1): Date {
  return mode === "week" ? at(day, by * 7) : new Date(day.getFullYear(), day.getMonth() + by, 1);
}
