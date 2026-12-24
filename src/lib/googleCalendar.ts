import { requireOptionalNativeModule } from "expo";
import Constants from "expo-constants";
import { AppState, Platform } from "react-native";
import type { CalendarEvent } from "../../supabase/functions/_shared/googleCalendar";
import { fromGoogleEvent, sortEvents, type ExternalEvent } from "./externalEvents";
import { supabase } from "./supabase";

// Aidha's side of the Google Calendar connection. The app only ever signs in and
// asks the google-calendar function for events: the Google token lives on the
// server (it also reads the calendar for the morning summary), and the function
// answers only to the signed-in user.
//
// The sign-in libraries need native code, so they're loaded only after
// checking it's there - an older build keeps working and just can't connect.
type AuthLibrary = typeof import("expo-auth-session");
type BrowserLibrary = typeof import("expo-web-browser");

let libraries: { auth: AuthLibrary; browser: BrowserLibrary } | null | undefined;

export function signInLibraries() {
  if (libraries !== undefined) return libraries;
  const available =
    Platform.OS !== "web" &&
    requireOptionalNativeModule("ExpoWebBrowser") !== null &&
    requireOptionalNativeModule("ExpoCrypto") !== null;
  libraries = available
    ? { auth: require("expo-auth-session") as AuthLibrary, browser: require("expo-web-browser") as BrowserLibrary }
    : null;
  return libraries;
}

const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.readonly"];
export const DISCOVERY = {
  authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenEndpoint: "https://oauth2.googleapis.com/token",
};

// This build's Google OAuth client (the dev and TestFlight apps have their own),
// set in app.config.ts. Null when Google isn't set up for this build.
export function googleClientId(): string | null {
  const id = Constants.expoConfig?.extra?.googleIosClientId;
  return typeof id === "string" && id.length > 0 ? id : null;
}

// Google sends the sign-in result back to the client id, reversed.
export function googleRedirectUri(clientId: string): string {
  return `com.googleusercontent.apps.${clientId.replace(/\.apps\.googleusercontent\.com$/, "")}:/oauthredirect`;
}

export interface GoogleStatus {
  connected: boolean;
  needsReconnect: boolean;
  email: string | null;
}

interface Reply {
  ok: boolean;
  reason?: "not_connected" | "reconnect" | "no_refresh_token" | "error";
}

// Why the last request failed, for Profile to show.
let problem: string | null = null;

export function lastGoogleProblem(): string | null {
  return problem;
}

async function call<T extends Reply>(body: object): Promise<T | null> {
  try {
    const { data, error } = await supabase.functions.invoke("google-calendar", { body });
    if (error) {
      // An HTTP failure carries the response; anything else never reached the server.
      const code = (error as { context?: { status?: number } }).context?.status;
      problem = code ? `The server answered with error ${code}.` : "Couldn't reach the server.";
      console.warn(`googleCalendar: request failed: ${problem} ${error.message}`);
      return null;
    }
    problem = null;
    return data as T;
  } catch (err) {
    problem = "Couldn't reach the server.";
    console.warn(`googleCalendar: request failed: ${String(err)}`);
    return null;
  }
}

// --- Connection -----------------------------------------------------------------

let status: GoogleStatus | undefined;

// Remembered for the session so the screens don't each ask the server. Null
// when it couldn't be checked (offline); the next call tries again.
export async function fetchGoogleStatus(force = false): Promise<GoogleStatus | null> {
  if (!googleClientId()) return { connected: false, needsReconnect: false, email: null };
  if (status && !force) return status;
  const reply = await call<Reply & { connected: boolean; needsReconnect: boolean; email: string | null }>({ action: "status" });
  if (!reply?.ok) return null;
  status = { connected: reply.connected, needsReconnect: reply.needsReconnect, email: reply.email };
  return status;
}

export type ConnectResult =
  | { ok: true; email: string | null }
  | { ok: false; reason: "unavailable" | "not_configured" | "cancelled" | "failed" };

// Opens Google's sign-in, then hands the one-time code to the server, which
// trades it for the long-lived token. Asks for read-only calendar access.
// `loginHint` picks out the account someone signed in to Aidha with.
export async function connectGoogle(loginHint?: string): Promise<ConnectResult> {
  const clientId = googleClientId();
  if (!clientId) return { ok: false, reason: "not_configured" };
  const libs = signInLibraries();
  if (!libs) return { ok: false, reason: "unavailable" };

  try {
    libs.browser.maybeCompleteAuthSession();
    const request = new libs.auth.AuthRequest({
      clientId,
      redirectUri: googleRedirectUri(clientId),
      scopes: SCOPES,
      usePKCE: true,
      // Offline access plus a fresh consent is what makes Google hand back a
      // refresh token, so the server can keep reading after the app is closed.
      prompt: libs.auth.Prompt.Consent,
      extraParams: { access_type: "offline", ...(loginHint ? { login_hint: loginHint } : {}) },
    });
    const result = await request.promptAsync(DISCOVERY);
    if (result.type === "cancel" || result.type === "dismiss") return { ok: false, reason: "cancelled" };
    if (result.type !== "success" || !result.params.code || !request.codeVerifier) return { ok: false, reason: "failed" };

    const reply = await call<Reply & { email: string | null }>({
      action: "connect",
      code: result.params.code,
      codeVerifier: request.codeVerifier,
      clientId,
    });
    if (!reply?.ok) return { ok: false, reason: "failed" };
    clearGoogleCache();
    status = { connected: true, needsReconnect: false, email: reply.email };
    return { ok: true, email: reply.email };
  } catch (err) {
    console.error("googleCalendar: sign-in failed", err);
    return { ok: false, reason: "failed" };
  }
}

export async function disconnectGoogle(): Promise<boolean> {
  const reply = await call<Reply>({ action: "disconnect" });
  if (!reply?.ok) return false;
  clearGoogleCache();
  status = { connected: false, needsReconnect: false, email: null };
  return true;
}

export interface GoogleCalendarChoice {
  id: string;
  title: string;
  color: string | null;
  shown: boolean;
}

export async function listGoogleCalendars(): Promise<GoogleCalendarChoice[] | null> {
  const reply = await call<Reply & { calendars: GoogleCalendarChoice[] }>({ action: "calendars" });
  if (reply?.reason === "reconnect") status = { connected: true, needsReconnect: true, email: status?.email ?? null };
  return reply?.ok ? reply.calendars : null;
}

export async function setGoogleCalendarShown(calendarId: string, shown: boolean): Promise<boolean> {
  const reply = await call<Reply>({ action: "set_calendar", calendarId, shown });
  if (reply?.ok) clearGoogleCache();
  return Boolean(reply?.ok);
}

// --- Events ---------------------------------------------------------------------

const DAY_MS = 86_400_000;
const CACHE_MS = 3 * 60_000;
// One wide window serves the usual screens (today, the week, the next two weeks)
// from a single request; anything outside it is fetched on its own.
const BEFORE_DAYS = 7;
const AFTER_DAYS = 45;

interface Cached {
  from: number;
  to: number;
  at: number;
  events: CalendarEvent[];
}

let main: Promise<Cached | null> | undefined;
let mainLoadedAt = 0;
const others = new Map<string, Cached>();

export function clearGoogleCache(): void {
  main = undefined;
  others.clear();
}

// Makes the next read ask Google again, while keeping what's loaded to fall back
// on. For pull-to-refresh, and for coming back to the app - likely right after
// adding something in Google Calendar.
export function expireGoogleCache(): void {
  mainLoadedAt = 0;
  for (const cached of others.values()) cached.at = 0;
}

// Registered when this file loads, so it runs before any screen reloads.
AppState?.addEventListener?.("change", (state) => {
  if (state === "active") expireGoogleCache();
});

// Nothing remembered about one account may show under the next.
supabase.auth?.onAuthStateChange?.((event) => {
  if (event !== "SIGNED_OUT") return;
  status = undefined;
  clearGoogleCache();
});

async function request(from: number, to: number): Promise<Cached | null> {
  const reply = await call<Reply & { events: CalendarEvent[] }>({
    action: "events",
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
  });
  if (reply?.reason === "reconnect") {
    status = { connected: true, needsReconnect: true, email: status?.email ?? null };
    clearGoogleCache();
    return null;
  }
  return reply?.ok ? { from, to, at: Date.now(), events: reply.events } : null;
}

function mainWindow(): Promise<Cached | null> {
  if (!main || Date.now() - mainLoadedAt > CACHE_MS) {
    const today = new Date();
    const first = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - BEFORE_DAYS * DAY_MS;
    const previous = main;
    mainLoadedAt = Date.now();
    const loading: Promise<Cached | null> = request(first, first + (BEFORE_DAYS + AFTER_DAYS) * DAY_MS).then(
      async (fresh) => {
        // A failed refresh keeps showing what was loaded before.
        const result = fresh ?? (previous ? await previous : null);
        // Nothing to show at all: try again next time rather than waiting it out.
        if (!result && main === loading) main = undefined;
        return result;
      }
    );
    main = loading;
  }
  return main;
}

async function eventsIn(start: Date, end: Date): Promise<CalendarEvent[]> {
  if (!googleClientId()) return [];
  const current = await fetchGoogleStatus();
  if (!current?.connected || current.needsReconnect) return [];

  const from = start.getTime();
  const to = end.getTime();
  const wide = await mainWindow();
  let source = wide && from >= wide.from && to <= wide.to ? wide : null;
  if (!source) {
    const key = `${from}|${to}`;
    let cached = others.get(key);
    if (!cached || Date.now() - cached.at > CACHE_MS) {
      const fresh = await request(from, to);
      if (fresh) others.set(key, fresh);
      cached = fresh ?? cached;
    }
    source = cached ?? null;
  }
  return (source?.events ?? []).filter((e) => touches(e, from, to));
}

// All-day events carry plain dates; compare them as local midnights.
function touches(event: CalendarEvent, from: number, to: number): boolean {
  const asTime = (value: string) =>
    event.allDay
      ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))).getTime()
      : new Date(value).getTime();
  const start = asTime(event.start);
  const end = Math.max(asTime(event.end), start + 1);
  return start < to && end > from;
}

// The connected Google Calendar's events touching [start, end), as the app
// shows them. Empty when not connected - or offline, if nothing was loaded yet.
export async function fetchGoogleEvents(start: Date, end: Date): Promise<ExternalEvent[]> {
  const events = await eventsIn(start, end);
  return sortEvents(events.map(fromGoogleEvent).filter((e): e is ExternalEvent => e !== null));
}

// The same events as the server sends them, for building the morning summary.
export function fetchGoogleCalendarEvents(start: Date, end: Date): Promise<CalendarEvent[]> {
  return eventsIn(start, end);
}
