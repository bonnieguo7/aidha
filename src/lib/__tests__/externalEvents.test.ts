import { coveredDays, eventsOnDay, isEventOver, timeLabel, toExternalEvent, rangeLabels, tripDay, tripLabel, withoutDuplicates, type ExternalEvent } from "../externalEvents";
import type { TaskRow } from "../../types/task";

const at = (s: string) => new Date(s);
const calendar = { id: "c1", title: "Work", color: "#00f" };
const raw = (title: string, start: string, end: string, extra: object = {}) => ({
  id: title,
  calendarId: "c1",
  title,
  startDate: at(start).toISOString(),
  endDate: at(end).toISOString(),
  ...extra,
});
const event = (title: string, start: string, end: string, extra: object = {}) =>
  toExternalEvent(raw(title, start, end, extra), calendar) as ExternalEvent;
const task = (title: string, when: string) => ({ title, datetime: at(when).toISOString() }) as TaskRow;

describe("toExternalEvent", () => {
  it("keeps the useful fields and gives each occurrence its own id", () => {
    const a = event("Standup", "2026-12-03T09:00:00", "2026-12-03T09:15:00", { recurrenceRule: { frequency: "daily" }, location: "  " });
    const b = toExternalEvent(raw("Standup", "2026-12-04T09:00:00", "2026-12-04T09:15:00"), calendar)!;
    expect(a).toMatchObject({ title: "Standup", calendarTitle: "Work", color: "#00f", recurring: true, location: null });
    expect(a.id).not.toBe(b.id);
  });

  it("drops cancelled events and names untitled ones", () => {
    expect(toExternalEvent(raw("x", "2026-12-03T09:00:00", "2026-12-03T10:00:00", { status: "canceled" }), calendar)).toBeNull();
    expect(toExternalEvent(raw("", "2026-12-03T09:00:00", "2026-12-03T10:00:00"), calendar)!.title).toBe("(No title)");
  });
});

describe("eventsOnDay / coveredDays", () => {
  const overnight = event("Flight", "2026-12-02T22:00:00", "2026-12-03T06:00:00");
  const allDay = event("Offsite", "2026-12-03T00:00:00", "2026-12-03T23:59:59", { allDay: true });
  const lunch = event("Lunch", "2026-12-03T12:00:00", "2026-12-03T13:00:00");

  it("includes events spilling into the day, all-day ones first", () => {
    expect(eventsOnDay([lunch, overnight, allDay], at("2026-12-03T15:00:00")).map((e) => e.title)).toEqual(["Offsite", "Flight", "Lunch"]);
    expect(eventsOnDay([allDay], at("2026-12-04T00:00:00"))).toEqual([]);
  });

  it("marks every covered day", () => {
    expect([...coveredDays([overnight])].sort()).toEqual(["2026-12-02", "2026-12-03"]);
    expect([...coveredDays([event("Late", "2026-12-03T22:00:00", "2026-12-04T00:00:00")])]).toEqual(["2026-12-03"]);
  });
});

describe("isEventOver", () => {
  const now = new Date(2026, 11, 22, 12, 0);
  const until = (day: number, hour = 0) => ({ end: new Date(2026, 11, day, hour).toISOString() });
  const day = (n: number) => new Date(2026, 11, n);

  it("is over when it ends", () => {
    expect(isEventOver(until(22, 11), day(22), now)).toBe(true);
    expect(isEventOver(until(22, 13), day(22), now)).toBe(false);
  });

  it("goes day by day when it spans several", () => {
    expect(isEventOver(until(24), day(21), now)).toBe(true);
    expect(isEventOver(until(24), day(22), now)).toBe(false);
    expect(isEventOver(until(24), day(23), now)).toBe(false);
  });
});

describe("withoutDuplicates", () => {
  const dinner = event("Crown Shy dinner reservation", "2026-12-03T19:00:00", "2026-12-03T21:00:00");

  it("hides an event Aidha already has", () => {
    expect(withoutDuplicates([dinner], [task("Dinner at Crown Shy", "2026-12-03T19:10:00")])).toEqual([]);
  });

  it("keeps different things, even at the same time or with the same name later", () => {
    expect(withoutDuplicates([dinner], [task("Call mom", "2026-12-03T19:00:00")])).toHaveLength(1);
    expect(withoutDuplicates([dinner], [task("Dinner at Crown Shy", "2026-12-03T21:00:00")])).toHaveLength(1);
  });
});

describe("timeLabel", () => {
  it("reads naturally for each kind of event", () => {
    const day = at("2026-12-03T00:00:00");
    expect(timeLabel(event("a", "2026-12-03T00:00:00", "2026-12-03T23:59:59", { allDay: true }), day)).toBe("All day");
    expect(timeLabel(event("b", "2026-12-02T22:00:00", "2026-12-03T06:00:00"), day)).toMatch(/^Until 6:00/);
    expect(timeLabel(event("c", "2026-12-03T22:00:00", "2026-12-04T01:00:00"), day)).toMatch(/^From 10:00/);
    expect(timeLabel(event("d", "2026-12-03T12:00:00", "2026-12-03T13:00:00"), day)).toMatch(/12:00.*-.*1:00/);
  });
});

describe("tripDay / tripLabel", () => {
  const trip = event("NYC trip", "2026-12-04T15:00:00", "2026-12-06T20:00:00");
  const day = (n: number) => new Date(2026, 11, n);

  it("says which day of the trip it is, with the time at either end", () => {
    expect(tripDay(trip, day(5))).toBe("Day 2 of 3");
    expect(tripLabel(trip, day(4))).toMatch(/^Day 1 of 3 · from 3:00/);
    expect(tripLabel(trip, day(5))).toBe("Day 2 of 3");
    expect(tripLabel(trip, day(6))).toMatch(/^Day 3 of 3 · until 8:00/);
  });

  it("counts whole all-day events without an extra day", () => {
    const offsite = event("Offsite", "2026-12-04T00:00:00", "2026-12-06T00:00:00", { allDay: true });
    expect(tripDay(offsite, day(5))).toBe("Day 2 of 2");
  });

  it("leaves a single day, or a night that crosses midnight, alone", () => {
    expect(tripDay(event("Flight", "2026-12-04T22:00:00", "2026-12-05T06:00:00"), day(5))).toBeNull();
    expect(tripDay(event("Holiday", "2026-12-04T00:00:00", "2026-12-05T00:00:00", { allDay: true }), day(4))).toBeNull();
  });
});

describe("rangeLabels", () => {
  it("gives the times of a timed event", () => {
    const labels = rangeLabels(event("Trip", "2026-12-04T15:00:00", "2026-12-06T20:00:00"));
    expect(labels.from).toMatch(/4.*3:00/);
    expect(labels.to).toMatch(/6.*8:00/);
  });

  it("ends an all-day event on its last day, without a time", () => {
    const labels = rangeLabels(event("Offsite", "2026-12-04T00:00:00", "2026-12-06T00:00:00", { allDay: true }));
    expect(labels.to).toMatch(/5/);
    expect(labels.to).not.toMatch(/:/);
  });
});
