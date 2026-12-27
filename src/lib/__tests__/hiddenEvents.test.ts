import { isHiddenEvent, type HiddenEvent } from "../../../supabase/functions/_shared/googleCalendar";
import { linkKey, seriesKey, withoutHidden, type ExternalEvent } from "../externalEvents";

function event(over: Partial<ExternalEvent>): ExternalEvent {
  return {
    id: "a@1",
    eventId: "a",
    source: "device",
    url: null,
    title: "Standup",
    start: "2026-12-28T14:00:00.000Z",
    end: "2026-12-28T14:15:00.000Z",
    allDay: false,
    recurring: false,
    location: null,
    calendarTitle: "Work",
    color: null,
    ...over,
  };
}

const hide = (e: ExternalEvent, whole = false): HiddenEvent => ({
  event_key: whole ? seriesKey(e)! : linkKey(e),
  whole_series: whole,
  title: e.title,
  starts_at: e.start,
});

const nextWeek = "2027-01-04T14:00:00.000Z";

describe("withoutHidden", () => {
  it("leaves out only the event that was removed", () => {
    const gone = event({});
    const other = event({ id: "b@1", eventId: "b", title: "Dentist" });
    expect(withoutHidden([gone, other], [hide(gone)])).toEqual([other]);
  });

  it("removes one occurrence of a repeating event, keeping the rest", () => {
    const today = event({ recurring: true });
    const later = event({ recurring: true, start: nextWeek });
    expect(withoutHidden([today, later], [hide(today)])).toEqual([later]);
  });

  it("removes every occurrence when the whole series goes", () => {
    const today = event({ recurring: true });
    const later = event({ recurring: true, start: nextWeek });
    expect(withoutHidden([today, later], [hide(today, true)])).toEqual([]);
  });

  it("knows Google's occurrences of one series apart from another's", () => {
    const google = (id: string, title: string, start: string) =>
      event({ id, eventId: id, source: "google", recurring: true, title, start });
    const first = google("cal:abc_20261228T140000Z", "Standup", "2026-12-28T14:00:00.000Z");
    const second = google("cal:abc_20270104T140000Z", "Standup", nextWeek);
    const gym = google("cal:xyz_20261228T180000Z", "Gym", "2026-12-28T18:00:00.000Z");
    expect(withoutHidden([first, second, gym], [hide(first, true)])).toEqual([gym]);
  });
});

describe("isHiddenEvent across calendars", () => {
  const hidden = [{ event_key: "phone-id", whole_series: false, title: "Dinner at Crown Shy", starts_at: nextWeek }];
  const fromGoogle = { key: "cal:g1", seriesKey: null, title: "Crown Shy dinner", start: nextWeek, allDay: false };

  it("recognises the same event under another calendar's key", () => {
    expect(isHiddenEvent(fromGoogle, hidden)).toBe(true);
  });

  it("keeps one with that name at another time", () => {
    expect(isHiddenEvent({ ...fromGoogle, start: "2027-01-11T14:00:00.000Z" }, hidden)).toBe(false);
  });

  it("needs the exact name to match a removed series", () => {
    const series = [{ event_key: "phone-id", whole_series: true, title: "Gym", starts_at: nextWeek }];
    const candidate = { ...fromGoogle, seriesKey: "cal:g", title: "Gym with Sam" };
    expect(isHiddenEvent(candidate, series)).toBe(false);
    expect(isHiddenEvent({ ...candidate, title: "gym" }, series)).toBe(true);
  });
});
