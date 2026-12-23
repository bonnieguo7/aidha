import { draftFromEvent, spansDays } from "../calendarCopy";
import { linkKey, type ExternalEvent } from "../externalEvents";

jest.mock("../supabase", () => ({ supabase: {} }));

const event = (over: Partial<ExternalEvent> = {}): ExternalEvent => ({
  id: "abc@123",
  eventId: "abc",
  source: "device",
  url: null,
  title: "Dentist",
  start: new Date(2026, 11, 24, 14, 0).toISOString(),
  end: new Date(2026, 11, 24, 15, 30).toISOString(),
  allDay: false,
  recurring: false,
  location: "12 Main St",
  calendarTitle: "Work",
  color: null,
  ...over,
});

describe("linkKey", () => {
  it("follows a one-off event if it moves, but keeps repeats apart", () => {
    expect(linkKey(event())).toBe("abc");
    expect(linkKey(event({ recurring: true }))).toBe(`abc@${event().start}`);
    expect(linkKey(event({ source: "google", id: "cal:xyz" }))).toBe("cal:xyz");
  });
});

describe("draftFromEvent", () => {
  it("carries over the title, time, length and place", () => {
    expect(draftFromEvent(event())).toMatchObject({
      id: "calendar:abc",
      type: "event",
      title: "Dentist",
      datetime: event().start,
      duration_minutes: 90,
      location_raw_text: "12 Main St",
      external_event_id: "abc",
    });
    expect(draftFromEvent(event({ location: null })).location_place_type).toBeNull();
  });

  it("gives an all-day event a daytime slot", () => {
    const draft = draftFromEvent(
      event({ allDay: true, start: new Date(2026, 11, 24).toISOString(), end: new Date(2026, 11, 25).toISOString() })
    );
    expect(new Date(draft.datetime!)).toEqual(new Date(2026, 11, 24, 9, 0));
    expect(draft.duration_minutes).toBe(720);
  });

  it("knows which events cover more than a day", () => {
    expect(spansDays(event())).toBe(false);
    expect(spansDays(event({ start: new Date(2026, 11, 24).toISOString(), end: new Date(2026, 11, 27).toISOString() }))).toBe(true);
  });
});
