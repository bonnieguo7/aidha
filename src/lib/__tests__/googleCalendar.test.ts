import {
  calendarDigestItems,
  emailFromIdToken,
  exchangeAuthCode,
  fetchCalendarEvents,
  GoogleAuthError,
  isShown,
  refreshAccessToken,
  toCalendarEvent,
  type CalendarEvent,
  type GoogleCalendarInfo,
} from "../../../supabase/functions/_shared/googleCalendar";
import { composeMorningMessage, toLocalWallClock, zonedTimeToUtc } from "../../../supabase/functions/_shared/morningDigest";
import { fromGoogleEvent, toExternalEvent, withoutPhoneCopies } from "../externalEvents";

const calendar: GoogleCalendarInfo = { id: "me@x.com", title: "Personal", color: "#00f", selected: true, primary: true };

const timed = (title: string, start: string, end: string, extra: object = {}) =>
  toCalendarEvent({ id: title, summary: title, start: { dateTime: start }, end: { dateTime: end }, ...extra }, calendar);
const allDay = (title: string, start: string, end: string) =>
  toCalendarEvent({ id: title, summary: title, start: { date: start }, end: { date: end } }, calendar)!;

const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;

afterEach(() => jest.restoreAllMocks());

describe("toCalendarEvent", () => {
  it("normalizes timed and all-day events", () => {
    expect(timed("Standup", "2026-12-03T09:00:00-05:00", "2026-12-03T09:15:00-05:00", { recurringEventId: "r" })).toMatchObject({
      id: "me@x.com:Standup",
      allDay: false,
      start: "2026-12-03T14:00:00.000Z",
      recurring: true,
      calendarTitle: "Personal",
    });
    expect(allDay("Trip", "2026-12-03", "2026-12-05")).toMatchObject({ allDay: true, start: "2026-12-03", end: "2026-12-05" });
  });

  it("leaves out cancelled, declined and working-location events", () => {
    const at = ["2026-12-03T09:00:00Z", "2026-12-03T10:00:00Z"] as const;
    expect(timed("a", ...at, { status: "cancelled" })).toBeNull();
    expect(timed("b", ...at, { eventType: "workingLocation" })).toBeNull();
    expect(timed("c", ...at, { attendees: [{ self: true, responseStatus: "declined" }] })).toBeNull();
    expect(timed("d", ...at, { attendees: [{ responseStatus: "declined" }] })).not.toBeNull();
  });
});

describe("which calendars show", () => {
  const holidays = { ...calendar, id: "en.usa#holiday@group.v.calendar.google.com", title: "Holidays" };

  it("follows Google's selection, minus holidays, unless the user chose", () => {
    expect(isShown(calendar, {})).toBe(true);
    expect(isShown({ ...calendar, selected: false }, {})).toBe(false);
    expect(isShown(holidays, {})).toBe(false);
    expect(isShown(holidays, { [holidays.id]: true })).toBe(true);
    expect(isShown(calendar, { [calendar.id]: false })).toBe(false);
  });
});

describe("talking to Google", () => {
  const idToken = `x.${btoa(JSON.stringify({ email: "me@x.com" })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.y`;

  it("trades the sign-in code with the PKCE verifier and no secret", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue(reply(200, { refresh_token: "r", id_token: idToken }));
    await expect(
      exchangeAuthCode({ clientId: "cid", code: "c", codeVerifier: "v", redirectUri: "app:/oauthredirect" })
    ).resolves.toEqual({ refreshToken: "r", email: "me@x.com" });
    const body = String(fetchMock.mock.calls[0][1]!.body);
    expect(body).toContain("code_verifier=v");
    expect(body).not.toContain("client_secret");
  });

  it("reads no email from a missing or broken token", () => {
    expect(emailFromIdToken(undefined)).toBeNull();
    expect(emailFromIdToken("not-a-token")).toBeNull();
  });

  it("tells a revoked connection apart from a passing failure", async () => {
    jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(reply(400, { error: "invalid_grant" }));
    await expect(refreshAccessToken("cid", "r")).rejects.toBeInstanceOf(GoogleAuthError);
    jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(reply(503, {}));
    const failure = await refreshAccessToken("cid", "r").catch((e) => e);
    expect(failure).not.toBeInstanceOf(GoogleAuthError);
  });

  it("follows pages, and one broken calendar doesn't hide the others", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const event = (id: string) => ({ id, start: { dateTime: "2026-12-03T10:00:00Z" }, end: { dateTime: "2026-12-03T11:00:00Z" } });
    jest.spyOn(globalThis, "fetch").mockImplementation(async (url: unknown) => {
      const u = String(url);
      if (u.includes("broken")) return reply(404, {});
      return u.includes("pageToken") ? reply(200, { items: [event("two")] }) : reply(200, { items: [event("one")], nextPageToken: "n" });
    });
    const events = await fetchCalendarEvents("t", [calendar, { ...calendar, id: "broken" }], "a", "b");
    expect(events.map((e) => e.id)).toEqual(["me@x.com:one", "me@x.com:two"]);
  });

  it("fails the whole read when the token is rejected", async () => {
    jest.spyOn(globalThis, "fetch").mockResolvedValue(reply(401, {}));
    await expect(fetchCalendarEvents("t", [calendar], "a", "b")).rejects.toBeInstanceOf(GoogleAuthError);
  });
});

describe("the morning summary", () => {
  const NY = "America/New_York";
  const local = (iso: string) => toLocalWallClock(iso, NY);
  const today = "2026-12-03";

  it("adds today's events, skipping ones already in Aidha", () => {
    const events = [
      allDay("Sam's birthday", "2026-12-03", "2026-12-04"),
      allDay("Yesterday", "2026-12-02", "2026-12-03"),
      timed("Dentist", "2026-12-03T09:00:00-05:00", "2026-12-03T10:00:00-05:00")!,
      timed("Crown Shy dinner reservation", "2026-12-03T19:00:00-05:00", "2026-12-03T21:00:00-05:00")!,
      timed("Tomorrow", "2026-12-04T09:00:00-05:00", "2026-12-04T10:00:00-05:00")!,
    ] as CalendarEvent[];
    const items = calendarDigestItems(events, today, local, [{ title: "Dinner at Crown Shy", when: `${today}T19:00` }]);
    expect(items.map((i) => i.title)).toEqual(["Sam's birthday", "Dentist"]);

    const message = composeMorningMessage({ today, items, habits: [] });
    expect(message).toContain("• All day: Sam's birthday");
    expect(message).toContain("• 9:00 AM Dentist");
    expect(message).not.toContain("12:00 AM");
  });

  it("finds the instant a local day starts, across daylight saving", () => {
    expect(zonedTimeToUtc("2026-12-03T00:00", NY)).toBe("2026-12-03T05:00:00.000Z");
    expect(zonedTimeToUtc("2026-07-03T00:00", NY)).toBe("2026-07-03T04:00:00.000Z");
    // Clocks jump forward at 2:00 on 8 March 2026.
    expect(zonedTimeToUtc("2026-03-08T00:00", NY)).toBe("2026-03-08T05:00:00.000Z");
    expect(zonedTimeToUtc("2026-03-09T00:00", NY)).toBe("2026-03-09T04:00:00.000Z");
  });
});

describe("Google events in the app", () => {
  it("turns all-day dates into local midnights", () => {
    const event = fromGoogleEvent(allDay("Trip", "2026-12-03", "2026-12-05"))!;
    expect(event.source).toBe("google");
    expect(new Date(event.start)).toEqual(new Date(2026, 11, 3));
    expect(new Date(event.end)).toEqual(new Date(2026, 11, 5));
  });

  it("drops the Google copy of an event the phone already shows", () => {
    const phone = toExternalEvent(
      { id: "p", calendarId: "c", title: "Dentist", startDate: "2026-12-03T14:00:00Z", endDate: "2026-12-03T15:00:00Z" },
      undefined
    )!;
    const same = fromGoogleEvent(timed("Dentist", "2026-12-03T14:00:00Z", "2026-12-03T15:00:00Z")!)!;
    const later = fromGoogleEvent(timed("Dentist follow-up", "2026-12-03T18:00:00Z", "2026-12-03T19:00:00Z")!)!;
    expect(withoutPhoneCopies([same, later], [phone])).toEqual([later]);
  });
});
