// Reading someone's Google Calendar. Shared by the google-calendar function
// (which serves the app) and the morning-digest job. It has no imports - only
// the global `fetch` - so Metro, Deno and Jest can all load it.
//
// Tokens only pass through here: callers keep the refresh token server-side and
// nothing in this file logs or returns one.

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com/calendar/v3";
const MAX_PAGES = 4;
const SAME_TIME_MINUTES = 15;

// Google no longer accepts the refresh token (revoked, or expired). The
// connection has to be made again.
export class GoogleAuthError extends Error {}

export interface GoogleCalendarInfo {
  id: string;
  title: string;
  color: string | null;
  // Whether Google Calendar itself shows it.
  selected: boolean;
  primary: boolean;
}

export interface CalendarEvent {
  // Unique per occurrence.
  id: string;
  title: string;
  allDay: boolean;
  // Timed events: an ISO instant. All-day events: "YYYY-MM-DD", the end being
  // the day after the last day.
  start: string;
  end: string;
  recurring: boolean;
  location: string | null;
  calendarId: string;
  calendarTitle: string;
  color: string | null;
  // Opens the event in Google Calendar.
  url: string | null;
}

// --- Signing in ---------------------------------------------------------------

function form(values: Record<string, string>): { method: string; headers: Record<string, string>; body: string } {
  return {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(values).toString(),
  };
}

// The email inside Google's ID token. The token comes straight from Google over
// TLS, so it's read here rather than verified again.
export function emailFromIdToken(idToken: string | undefined): string | null {
  try {
    const payload = idToken?.split(".")[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "="));
    const email = JSON.parse(json).email;
    return typeof email === "string" ? email : null;
  } catch {
    return null;
  }
}

// Trades the one-time code from the sign-in screen for tokens. Google's iOS
// clients have no secret; the PKCE verifier is what proves it's the same app.
export async function exchangeAuthCode(args: {
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<{ refreshToken: string | null; email: string | null }> {
  const res = await fetch(
    TOKEN_URL,
    form({
      grant_type: "authorization_code",
      client_id: args.clientId,
      code: args.code,
      code_verifier: args.codeVerifier,
      redirect_uri: args.redirectUri,
    })
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google sign-in failed (${data.error ?? res.status}).`);
  return { refreshToken: data.refresh_token ?? null, email: emailFromIdToken(data.id_token) };
}

export async function refreshAccessToken(clientId: string, refreshToken: string): Promise<string> {
  const res = await fetch(
    TOKEN_URL,
    form({ grant_type: "refresh_token", client_id: clientId, refresh_token: refreshToken })
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.error === "invalid_grant") throw new GoogleAuthError("Google no longer accepts this connection.");
    throw new Error(`Couldn't refresh Google access (${data.error ?? res.status}).`);
  }
  return data.access_token as string;
}

// Best effort: tells Google the token is no longer wanted.
export async function revokeToken(refreshToken: string): Promise<void> {
  try {
    await fetch(REVOKE_URL, form({ token: refreshToken }));
  } catch {
    // The connection is removed on our side either way.
  }
}

// --- Calendars ------------------------------------------------------------------

async function api<T>(accessToken: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (res.status === 401) throw new GoogleAuthError("Google rejected the access token.");
  if (!res.ok) throw new Error(`Google Calendar request failed (${res.status}).`);
  return (await res.json()) as T;
}

interface ApiCalendar {
  id: string;
  summary?: string;
  summaryOverride?: string;
  backgroundColor?: string;
  selected?: boolean;
  primary?: boolean;
  hidden?: boolean;
  deleted?: boolean;
}

export async function listCalendars(accessToken: string): Promise<GoogleCalendarInfo[]> {
  const data = await api<{ items?: ApiCalendar[] }>(accessToken, "/users/me/calendarList?minAccessRole=reader&maxResults=250");
  return (data.items ?? [])
    .filter((c) => !c.deleted && !c.hidden)
    .map((c) => ({
      id: c.id,
      title: c.summaryOverride?.trim() || c.summary?.trim() || c.id,
      color: c.backgroundColor ?? null,
      selected: Boolean(c.selected),
      primary: Boolean(c.primary),
    }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || a.title.localeCompare(b.title));
}

// Whether a calendar shows when the user hasn't chosen: what Google Calendar
// shows, minus public holidays.
export function shownByDefault(calendar: GoogleCalendarInfo): boolean {
  return calendar.selected && !/holiday/i.test(calendar.id) && !/holiday/i.test(calendar.title);
}

export function isShown(calendar: GoogleCalendarInfo, overrides: Record<string, boolean>): boolean {
  return typeof overrides[calendar.id] === "boolean" ? overrides[calendar.id] : shownByDefault(calendar);
}

// --- Events ---------------------------------------------------------------------

interface ApiEvent {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  htmlLink?: string;
  eventType?: string;
  recurringEventId?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
}

// Null for events that shouldn't be listed: cancelled, declined, "working from"
// markers, or ones without a usable time.
export function toCalendarEvent(raw: ApiEvent, calendar: GoogleCalendarInfo): CalendarEvent | null {
  if (raw.status === "cancelled" || raw.eventType === "workingLocation") return null;
  if (raw.attendees?.some((a) => a.self && a.responseStatus === "declined")) return null;

  const allDay = Boolean(raw.start?.date && !raw.start.dateTime);
  const startRaw = allDay ? raw.start?.date : raw.start?.dateTime;
  const endRaw = allDay ? raw.end?.date : raw.end?.dateTime;
  if (!startRaw) return null;

  let start = startRaw;
  let end = endRaw ?? startRaw;
  if (!allDay) {
    const s = new Date(startRaw);
    const e = new Date(end);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
    start = s.toISOString();
    end = e.toISOString();
  }

  return {
    id: `${calendar.id}:${raw.id}`,
    title: raw.summary?.trim() || "(No title)",
    allDay,
    start,
    end,
    recurring: Boolean(raw.recurringEventId),
    location: raw.location?.trim() || null,
    calendarId: calendar.id,
    calendarTitle: calendar.title,
    color: calendar.color,
    url: raw.htmlLink ?? null,
  };
}

async function calendarEvents(
  accessToken: string,
  calendar: GoogleCalendarInfo,
  timeMin: string,
  timeMax: string
): Promise<CalendarEvent[]> {
  const out: CalendarEvent[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = new URLSearchParams({
      timeMin,
      timeMax,
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250",
    });
    if (pageToken) query.set("pageToken", pageToken);
    const data = await api<{ items?: ApiEvent[]; nextPageToken?: string }>(
      accessToken,
      `/calendars/${encodeURIComponent(calendar.id)}/events?${query.toString()}`
    );
    for (const raw of data.items ?? []) {
      const event = toCalendarEvent(raw, calendar);
      if (event) out.push(event);
    }
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

// Events from the given calendars touching [timeMin, timeMax), earliest first.
// One calendar failing (say, one that was just unshared) doesn't hide the rest;
// a rejected token fails the whole call.
export async function fetchCalendarEvents(
  accessToken: string,
  calendars: GoogleCalendarInfo[],
  timeMin: string,
  timeMax: string
): Promise<CalendarEvent[]> {
  const results = await Promise.all(
    calendars.map((calendar) =>
      calendarEvents(accessToken, calendar, timeMin, timeMax).catch((err) => {
        if (err instanceof GoogleAuthError) throw err;
        console.error(`google calendar: skipped one calendar: ${String(err)}`);
        return [] as CalendarEvent[];
      })
    )
  );
  return results.flat().sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
}

// --- Matching and the morning summary --------------------------------------------

function titleWords(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !["at", "the", "with", "and", "to", "of"].includes(w));
}

// "Dinner at Crown Shy" and "Crown Shy dinner reservation" are the same thing:
// most of the shorter title's words appear in the other.
export function similarTitles(a: string, b: string): boolean {
  const x = titleWords(a);
  const y = titleWords(b);
  if (x.length === 0 || y.length === 0) return a.trim().toLowerCase() === b.trim().toLowerCase();
  const [short, long] = x.length <= y.length ? [x, new Set(y)] : [y, new Set(x)];
  return short.filter((w) => long.has(w)).length / short.length > 0.5;
}

export const SAME_TIME_WINDOW_MINUTES = SAME_TIME_MINUTES;

// --- Events removed from Aidha ----------------------------------------------------

// A row of hidden_events: an event, or a whole repeating one, that the user
// doesn't want to see in Aidha. The calendar itself is never changed.
export interface HiddenEvent {
  event_key: string;
  whole_series: boolean;
  title: string;
  starts_at: string;
}

export interface HideableEvent {
  key: string;
  // Shared by every occurrence; null for an event that doesn't repeat.
  seriesKey: string | null;
  title: string;
  start: string;
  allDay: boolean;
}

// Google names each occurrence "<series>_20261227T150000Z" (all-day: "_20261227").
export function googleSeriesKey(id: string): string {
  return id.replace(/_\d{8}(T\d{6}Z)?$/, "");
}

// All-day events start at a different instant in each time zone.
const ALL_DAY_WINDOW_MS = 14 * 3_600_000;

export function isHiddenEvent(event: HideableEvent, hidden: HiddenEvent[]): boolean {
  return hidden.some((h) => {
    if (h.event_key === (h.whole_series ? event.seriesKey : event.key)) return true;
    // The same event read from somewhere else has another key, so go by its
    // name and time. With every occurrence removed there's no time to check, so
    // the name has to be exactly the same.
    if (h.whole_series) {
      return event.seriesKey !== null && h.title.trim().toLowerCase() === event.title.trim().toLowerCase();
    }
    if (!similarTitles(h.title, event.title)) return false;
    const window = event.allDay ? ALL_DAY_WINDOW_MS : SAME_TIME_MINUTES * 60_000;
    return Math.abs(Date.parse(h.starts_at) - Date.parse(event.start)) <= window;
  });
}

export interface DigestEventItem {
  type: "event";
  title: string;
  when: string;
  allDay: boolean;
  leaveBy: null;
  location: string | null;
  priority: null;
  flexible: false;
}

// The day's calendar events as morning-summary items, leaving out any already
// in Aidha (about the same time, matching title). `existing` and the result use
// local wall-clock times ("YYYY-MM-DDTHH:mm") in the user's time zone.
export function calendarDigestItems(
  events: CalendarEvent[],
  today: string,
  toLocal: (iso: string) => string,
  existing: { title: string; when: string | null }[]
): DigestEventItem[] {
  const minutes = (when: string) => Date.parse(`${when}:00Z`) / 60_000;
  const items: DigestEventItem[] = [];
  for (const event of events) {
    const when = event.allDay ? `${event.start}T00:00` : toLocal(event.start);
    if (event.allDay) {
      // The end is exclusive: it still counts today if it ends after today.
      if (!(event.start <= today && event.end > today)) continue;
    } else if (!when.startsWith(today)) {
      continue;
    }
    const duplicate = existing.some(
      (item) =>
        item.when !== null &&
        (event.allDay
          ? item.when.slice(0, 10) === today
          : Math.abs(minutes(item.when) - minutes(when)) <= SAME_TIME_MINUTES) &&
        similarTitles(item.title, event.title)
    );
    if (duplicate) continue;
    items.push({
      type: "event",
      title: event.title,
      when: event.allDay ? `${today}T00:00` : when,
      allDay: event.allDay,
      leaveBy: null,
      location: event.location,
      priority: null,
      flexible: false,
    });
  }
  return items;
}
