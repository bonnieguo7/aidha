import type { ExternalEvent } from "../externalEvents";
import { buildTodayGroups, calendarRows } from "../todayGroups";
import type { TaskRow } from "../../types/task";

jest.mock("../supabase", () => ({ supabase: {} }));

const at = (hour: number, minute = 0, day = 23) => new Date(2026, 11, day, hour, minute).toISOString();
const now = new Date(at(14));

const event = (over: Partial<ExternalEvent> = {}): ExternalEvent => ({
  id: "m@1",
  eventId: "m",
  source: "device",
  url: null,
  title: "Massage",
  start: at(15, 30),
  end: at(16, 30),
  allDay: false,
  recurring: false,
  location: null,
  calendarTitle: "Home",
  color: null,
  ...over,
});

const task = (over: Partial<TaskRow>): TaskRow =>
  ({
    id: "deposit",
    type: "task",
    title: "Cash in apartment deposit",
    datetime: at(21, 26),
    duration_minutes: null,
    requires_downtime: false,
    priority: null,
    leaving_by: null,
    ...over,
  }) as TaskRow;

describe("Next up with calendar events", () => {
  it("picks an earlier calendar event over a later task", () => {
    const groups = buildTodayGroups([task({})], now, calendarRows([event()]));
    expect(groups.hero?.title).toBe("Massage");
    expect(groups.heroReason).toBe("upcoming");
    expect(groups.laterTodayList.map((t) => t.id)).toEqual(["deposit"]);
  });

  it("keeps a task that comes first, including one to leave for", () => {
    const groups = buildTodayGroups([task({ datetime: at(16), leaving_by: at(15) })], now, calendarRows([event()]));
    expect(groups.hero?.id).toBe("deposit");
    expect(groups.laterTodayList).toEqual([]);
  });

  it("shows an event that is happening now", () => {
    const groups = buildTodayGroups([task({})], now, calendarRows([event({ start: at(13, 30), end: at(14, 30) })]));
    expect(groups.hero?.title).toBe("Massage");
    expect(groups.heroReason).toBe("now");
  });

  it("ranks an upcoming event above an overdue task", () => {
    const groups = buildTodayGroups([task({ datetime: at(9) })], now, calendarRows([event()]));
    expect(groups.hero?.title).toBe("Massage");
    expect(groups.overdueList.map((t) => t.id)).toEqual(["deposit"]);
  });

  it("ignores events that have ended, are all day, or run over several days", () => {
    const events = [
      event({ start: at(10), end: at(11) }),
      event({ allDay: true, start: at(0), end: at(0, 0, 24) }),
      event({ start: at(15), end: at(15, 0, 26) }),
    ];
    expect(buildTodayGroups([task({})], now, calendarRows(events)).hero?.id).toBe("deposit");
  });
});
