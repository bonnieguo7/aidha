import type { TaskRow } from "../../types/task";
import { buildAgenda, groupArchive, markedDays } from "../agenda";
import { monthCells, step, visibleRange, weekDays } from "../calendarGrid";
import type { ExternalEvent } from "../externalEvents";

const now = new Date(2026, 11, 22, 12, 0);
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
const item = (title: string, over: Partial<TaskRow> = {}) =>
  ({ type: "task", title, datetime: null, priority: null, requires_downtime: false, duration_minutes: null, completed_at: null, ...over }) as TaskRow;
const external = (title: string, start: string, end: string, allDay = false) =>
  ({ id: title, eventId: title, title, start, end, allDay }) as ExternalEvent;

const agenda = (over: Partial<Parameters<typeof buildAgenda>[0]>) =>
  buildAgenda({ open: [], dated: [], external: [], pickedDay: now, externalUntil: new Date(2027, 0, 5), now, ...over }).map((s) => [
    s.title,
    s.items.map((i) => (i.kind === "task" ? i.task.title : i.event.title)),
  ]);

it("lists tasks and events together, by day and in time order", () => {
  expect(
    agenda({
      open: [
        item("water plants", { datetime: at(25, 9) }),
        item("invoice", { datetime: at(22, 15) }),
        item("dentist", { type: "event", datetime: at(22, 14) }),
        item("bill", { datetime: at(21, 9) }),
        item("passport"),
        item("lunch", { type: "event", datetime: at(23, 12) }),
      ],
      external: [external("standup", at(23, 9), at(23, 10)), external("holiday", at(23, 0), at(24, 0), true)],
    })
  ).toEqual([
    ["Overdue", ["bill"]],
    ["Today", ["dentist", "invoice"]],
    ["Anytime", ["passport"]],
    ["Tomorrow", ["holiday", "standup", "lunch"]],
    ["Friday, December 25", ["water plants"]],
  ]);
});

it("always lists today and the picked day, even with nothing on them", () => {
  expect(agenda({ pickedDay: new Date(2026, 11, 28) })).toEqual([
    ["Today", []],
    ["Monday, December 28", []],
  ]);
});

it("puts a picked past day first, with what got done on it", () => {
  const done = item("yoga", { type: "event", datetime: at(20, 9), is_completed: true });
  expect(agenda({ dated: [done, item("other day", { datetime: at(19, 9) })], pickedDay: new Date(2026, 11, 20) })).toEqual([
    ["Sunday, December 20", ["yoga"]],
    ["Today", []],
  ]);
});

it("drops calendar events that are over, and lists far-off ones only when picked", () => {
  const events = [external("breakfast", at(22, 8), at(22, 9)), external("party", new Date(2027, 0, 9, 18).toISOString(), new Date(2027, 0, 9, 20).toISOString())];
  expect(agenda({ external: events })).toEqual([["Today", []]]);
  expect(agenda({ external: events, pickedDay: new Date(2027, 0, 9) })).toEqual([
    ["Today", []],
    ["Saturday, January 9, 2027", ["party"]],
  ]);
});

it("repeats an event that spans days under each of them", () => {
  expect(agenda({ external: [external("trip", at(23, 0), at(25, 0), true)] })).toEqual([
    ["Today", []],
    ["Tomorrow", ["trip"]],
    ["Thursday, December 24", ["trip"]],
  ]);
});

it("dots days with tasks as well as events, but not flexible nudges", () => {
  const open = [item("task", { datetime: at(25, 9) }), item("nudge", { datetime: at(26, 9), requires_downtime: true })];
  const dated = [...open, item("done early", { datetime: at(27, 9), is_completed: true }), item("past", { datetime: at(20, 9), is_completed: true })];
  expect([...markedDays(open, dated, now)].sort()).toEqual(["2026-12-20", "2026-12-25"]);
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
