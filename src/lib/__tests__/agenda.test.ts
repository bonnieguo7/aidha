import type { TaskRow } from "../../types/task";
import { agendaDay, agendaWeek, anytimeTasks, groupArchive, markedDays, weekTitle, withLatest, type AgendaDay } from "../agenda";
import { monthCells, step, visibleRange, weekDays } from "../calendarGrid";
import type { ExternalEvent } from "../externalEvents";

const now = new Date(2026, 11, 22, 12, 0);
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
const item = (title: string, over: Partial<TaskRow> = {}) =>
  ({ type: "task", title, datetime: null, priority: null, requires_downtime: false, duration_minutes: null, completed_at: null, ...over }) as TaskRow;
const external = (title: string, start: string, end: string, allDay = false) =>
  ({ id: title, eventId: title, title, start, end, allDay }) as ExternalEvent;

const listed = (d: AgendaDay) => [d.title, d.items.map((i) => (i.kind === "task" ? i.task.title : i.event.title))];
const day = (n: number) => new Date(2026, 11, n);

describe("agendaDay", () => {
  const rows = [
    item("invoice", { datetime: at(22, 15) }),
    item("dentist", { type: "event", datetime: at(22, 14) }),
    item("bill", { datetime: at(21, 9) }),
    item("passport"),
    item("nudge", { datetime: at(22, 9), requires_downtime: true }),
    item("lunch", { type: "event", datetime: at(23, 12) }),
  ];

  it("lists that day's tasks and events in time order, and nothing else", () => {
    expect(listed(agendaDay(rows, [external("standup", at(22, 9), at(22, 10))], now, now))).toEqual([
      "Today",
      ["standup", "dentist", "invoice"],
    ]);
    expect(listed(agendaDay(rows, [], day(25), now))).toEqual(["Friday, December 25", []]);
  });

  it("keeps what's done, or over, on its day", () => {
    const done = item("yoga", { type: "event", datetime: at(20, 9), is_completed: true });
    expect(listed(agendaDay([done], [external("brunch", at(20, 11), at(20, 12))], day(20), now))).toEqual([
      "Sunday, December 20",
      ["yoga", "brunch"],
    ]);
  });
});

describe("agendaWeek", () => {
  it("lists the days of the week that have something, Sunday first", () => {
    const rows = [
      item("next week", { datetime: at(27, 9) }),
      item("saturday", { datetime: at(26, 9) }),
      item("sunday", { datetime: at(20, 9) }),
      item("last week", { datetime: at(19, 9) }),
    ];
    expect(agendaWeek(rows, [], now, now).map(listed)).toEqual([
      ["Sunday, December 20", ["sunday"]],
      ["Saturday, December 26", ["saturday"]],
    ]);
  });

  it("repeats an event that spans days under each of them", () => {
    expect(agendaWeek([], [external("trip", at(23, 0), at(25, 0), true)], now, now).map(listed)).toEqual([
      ["Tomorrow", ["trip"]],
      ["Thursday, December 24", ["trip"]],
    ]);
  });
});

it("names the weeks close by", () => {
  expect(weekTitle(day(26), now)).toEqual({ name: "This week", range: "Dec 20 - Dec 26" });
  expect(weekTitle(day(27), now).name).toBe("Next week");
  expect(weekTitle(day(19), now).name).toBe("Last week");
  expect(weekTitle(new Date(2027, 0, 9), now)).toEqual({ name: null, range: "Jan 3 - Jan 9" });
});

it("lists undated things and flexible nudges as anytime, important ones first", () => {
  const open = [
    item("low"),
    item("dated", { datetime: at(25, 9) }),
    // A priority left on an event doesn't count.
    item("an event", { type: "event", priority: "high" }),
    item("nudge", { datetime: at(26, 9), requires_downtime: true, priority: "normal" }),
    item("high", { priority: "high" }),
  ];
  expect(anytimeTasks(open).map((t) => t.title)).toEqual(["high", "nudge", "an event", "low"]);
});

it("prefers the open copy of a row, and lists it once", () => {
  const rows = withLatest([item("old", { id: "1" }), item("done", { id: "2" })], [item("new", { id: "1" })]);
  expect(rows.map((t) => t.title)).toEqual(["new", "done"]);
});

it("dots days with tasks as well as events, but not flexible nudges", () => {
  const rows = [
    item("task", { datetime: at(25, 9) }),
    item("nudge", { datetime: at(26, 9), requires_downtime: true }),
    item("past", { datetime: at(20, 9), is_completed: true }),
  ];
  expect([...markedDays(rows)].sort()).toEqual(["2026-12-20", "2026-12-25"]);
});

it("groups the archive by month, latest first, using an event's own time", () => {
  const rows = [
    item("old", { completed_at: new Date(2026, 10, 3).toISOString() }),
    item("event", { type: "event", datetime: at(10, 9) }),
    item("new", { completed_at: at(20, 9) }),
  ];
  expect(groupArchive(rows).map((s) => [s.title, s.data.map((t) => t.title)])).toEqual([
    ["December 2026", ["new", "event"]],
    ["November 2026", ["old"]],
  ]);
  expect(groupArchive([])).toEqual([]);
});

it("works out the weeks and months the calendar shows", () => {
  expect(weekDays(now).map((d) => d.getDate())).toEqual([20, 21, 22, 23, 24, 25, 26]);
  expect(monthCells(now)).toHaveLength(35);
  expect(monthCells(now).slice(0, 3).map((d) => d?.getDate() ?? null)).toEqual([null, null, 1]);
  const { from, to } = visibleRange(now);
  expect([from, to]).toEqual([new Date(2026, 10, 29), new Date(2027, 0, 3)]);
  expect(step(new Date(2027, 0, 31), "month", 1)).toEqual(new Date(2027, 1, 1));
  expect(step(now, "week", -1)).toEqual(new Date(2026, 11, 15, 0, 0));
});
