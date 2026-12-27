import { createBlankTask } from "../manualTask";
import { dateParts, moreSummary, taskDate, whenSummary, withDate, withoutDate, withTime } from "../pendingTask";
import { detailForFrequency } from "../recurrenceLabel";
import type { ParsedTask } from "../../types/task";

const NOW = new Date(2026, 11, 25, 14, 20);
const task = (over: Partial<ParsedTask> = {}): ParsedTask => ({ ...createBlankTask(), title: "Dry cleaning", ...over });
const dated = (over: Partial<ParsedTask> = {}) => task({ datetime: "2026-12-28T17:00:00", date_certainty: "exact", ...over });

describe("changing the date and time", () => {
  it("keeps the time when the day moves, and the day when the time does", () => {
    expect(withDate(dated(), "2026-12-30", NOW).datetime).toBe("2026-12-30T17:00:00");
    expect(withTime(dated(), "08:15").datetime).toBe("2026-12-28T08:15:00");
  });

  it("starts a first date at 9, or the next full hour if it's today", () => {
    expect(withDate(task(), "2026-12-26", NOW)).toMatchObject({ datetime: "2026-12-26T09:00:00", date_certainty: "exact" });
    expect(withDate(task(), "2026-12-25", NOW).datetime).toBe("2026-12-25T15:00:00");
    expect(withDate(task(), "2026-12-01", NOW).datetime).toBe("2026-12-01T09:00:00");
  });

  it("ignores a time without a day", () => {
    expect(withTime(task(), "08:15").datetime).toBeNull();
  });

  it("removes the date along with the length", () => {
    expect(withoutDate(dated({ duration_minutes: 30, requires_downtime: false }))).toMatchObject({
      datetime: null,
      date_certainty: "none",
      requires_downtime: true,
      duration_minutes: null,
    });
  });

  it("reads the datetime as local", () => {
    expect(dateParts(dated())).toEqual({ date: "2026-12-28", time: "17:00" });
    expect(taskDate(dated())).toEqual(new Date(2026, 11, 28, 17, 0));
    expect(taskDate(task())).toBeNull();
  });
});

describe("summaries", () => {
  it("sums up when it is", () => {
    expect(whenSummary(dated()).title).toMatch(/Dec 28 · 5:00/);
    expect(whenSummary(dated()).detail).toBe("No length · Doesn't repeat");
    expect(
      whenSummary(dated({ duration_minutes: 90, recurring: { frequency: "weekly", interval_detail: "day_of_week:monday" } })).detail
    ).toBe("1 hr 30 min · Every week on Mon");
  });

  it("says so when there's no date", () => {
    expect(whenSummary(task())).toEqual({ title: "Add a date", detail: "Doesn't repeat" });
    expect(whenSummary(task({ date_certainty: "approximate" })).title).toBe("Soon, no fixed time");
  });

  it("leaves priority out for an event", () => {
    expect(moreSummary(task())).toEqual({ title: "Low priority", detail: "No notes" });
    expect(moreSummary(task({ type: "event", priority: "high", notes: "- Ticket\n- ID" }))).toEqual({
      title: "Notes",
      detail: "Ticket, ID",
    });
  });
});

it("keeps a repeat's days only while they still mean something", () => {
  expect(detailForFrequency("weekly", "day_of_week:monday")).toBe("day_of_week:monday");
  expect(detailForFrequency("monthly", "day_of_month:3")).toBe("day_of_month:3");
  expect(detailForFrequency("monthly", "day_of_week:monday")).toBeNull();
  expect(detailForFrequency("daily", "day_of_week:monday")).toBeNull();
});
