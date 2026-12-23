import { createClient } from "https://esm.sh/@supabase/supabase-js@2.111.0";
import { corsHeaders } from "../_shared/cors.ts";
import {
  exchangeAuthCode,
  fetchCalendarEvents,
  GoogleAuthError,
  isShown,
  listCalendars,
  refreshAccessToken,
  revokeToken,
} from "../_shared/googleCalendar.ts";

// The app's door to a user's Google Calendar. Every call must come from a
// signed-in user (their own session token - the public anon key is refused),
// and each user can only ever reach their own connection.
//
// The Google refresh token is stored in google_calendar_connections, which the
// app can't read, and is never sent back. Responses are always 200 with
// { ok: true, ... } or { ok: false, reason } for expected cases such as "not
// connected" or "needs reconnecting"; other statuses mean a bad request.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
// The iOS OAuth client ids the app may sign in with (dev and production builds
// have different ones), comma separated. Public values, set as a function secret.
const CLIENT_IDS = (Deno.env.get("GOOGLE_IOS_CLIENT_IDS") ?? "")
  .split(",")
  .map((id) => id.trim())
  .filter(Boolean);

const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 62;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const notConnected = () => jsonResponse({ ok: false, reason: "not_connected" });
const needsReconnect = () => jsonResponse({ ok: false, reason: "reconnect" });

// Google's redirect for an iOS client: its client id, reversed.
function redirectUriFor(clientId: string): string {
  return `com.googleusercontent.apps.${clientId.replace(/\.apps\.googleusercontent\.com$/, "")}:/oauthredirect`;
}

interface Connection {
  client_id: string;
  refresh_token: string;
  status: "active" | "needs_reconnect";
  google_email: string | null;
  calendar_overrides: Record<string, boolean>;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Use POST." }, 405);
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return jsonResponse({ error: "Server misconfigured." }, 500);

  const jwt = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!jwt) return jsonResponse({ error: "Sign in first." }, 401);
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  // A real user's token only: the anon key is a valid JWT but belongs to no user.
  const { data: auth, error: authError } = await supabase.auth.getUser(jwt);
  if (authError || !auth.user) return jsonResponse({ error: "Sign in first." }, 401);
  const userId = auth.user.id;

  // deno-lint-ignore no-explicit-any
  const body: any = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") return jsonResponse({ error: "Missing action." }, 400);

  async function loadConnection(): Promise<Connection | null> {
    const { data, error } = await supabase
      .from("google_calendar_connections")
      .select("client_id, refresh_token, status, google_email, calendar_overrides")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(`connection: ${error.message}`);
    return data as Connection | null;
  }

  // The connection and a fresh access token, or the response to send instead.
  async function session(): Promise<{ connection: Connection; accessToken: string } | Response> {
    const connection = await loadConnection();
    if (!connection) return notConnected();
    if (connection.status === "needs_reconnect") return needsReconnect();
    try {
      return { connection, accessToken: await refreshAccessToken(connection.client_id, connection.refresh_token) };
    } catch (err) {
      if (err instanceof GoogleAuthError) return await markNeedsReconnect();
      throw err;
    }
  }

  async function markNeedsReconnect(): Promise<Response> {
    await supabase
      .from("google_calendar_connections")
      .update({ status: "needs_reconnect", updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    return needsReconnect();
  }

  try {
    switch (body.action) {
      case "status": {
        const connection = await loadConnection();
        return jsonResponse({
          ok: true,
          configured: CLIENT_IDS.length > 0,
          connected: connection !== null,
          needsReconnect: connection?.status === "needs_reconnect",
          email: connection?.google_email ?? null,
        });
      }

      case "connect": {
        const { code, codeVerifier, clientId } = body;
        if (![code, codeVerifier, clientId].every((v) => typeof v === "string" && v.length > 0)) {
          return jsonResponse({ error: "Missing sign-in details." }, 400);
        }
        if (!CLIENT_IDS.includes(clientId)) return jsonResponse({ error: "Unknown Google client." }, 400);
        const { refreshToken, email } = await exchangeAuthCode({
          clientId,
          code,
          codeVerifier,
          redirectUri: redirectUriFor(clientId),
        });
        if (!refreshToken) return jsonResponse({ ok: false, reason: "no_refresh_token" });
        // Calendar choices already made are kept when reconnecting.
        const { error } = await supabase.from("google_calendar_connections").upsert(
          {
            user_id: userId,
            google_email: email,
            client_id: clientId,
            refresh_token: refreshToken,
            status: "active",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
        if (error) throw new Error(`save: ${error.message}`);
        return jsonResponse({ ok: true, email });
      }

      case "calendars": {
        const s = await session();
        if (s instanceof Response) return s;
        const calendars = await listCalendars(s.accessToken);
        return jsonResponse({
          ok: true,
          email: s.connection.google_email,
          calendars: calendars.map((c) => ({
            id: c.id,
            title: c.title,
            color: c.color,
            shown: isShown(c, s.connection.calendar_overrides ?? {}),
          })),
        });
      }

      case "set_calendar": {
        if (typeof body.calendarId !== "string" || typeof body.shown !== "boolean") {
          return jsonResponse({ error: "Missing calendar choice." }, 400);
        }
        const connection = await loadConnection();
        if (!connection) return notConnected();
        const overrides = { ...(connection.calendar_overrides ?? {}), [body.calendarId]: body.shown };
        const { error } = await supabase
          .from("google_calendar_connections")
          .update({ calendar_overrides: overrides, updated_at: new Date().toISOString() })
          .eq("user_id", userId);
        if (error) throw new Error(`save: ${error.message}`);
        return jsonResponse({ ok: true });
      }

      case "events": {
        const from = new Date(body.from);
        const to = new Date(body.to);
        if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) {
          return jsonResponse({ error: "Bad date range." }, 400);
        }
        if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
          return jsonResponse({ error: "Date range too long." }, 400);
        }
        const s = await session();
        if (s instanceof Response) return s;
        const calendars = (await listCalendars(s.accessToken)).filter((c) =>
          isShown(c, s.connection.calendar_overrides ?? {})
        );
        const events = await fetchCalendarEvents(s.accessToken, calendars, from.toISOString(), to.toISOString());
        return jsonResponse({ ok: true, events });
      }

      case "disconnect": {
        const connection = await loadConnection();
        if (connection) await revokeToken(connection.refresh_token);
        const { error } = await supabase.from("google_calendar_connections").delete().eq("user_id", userId);
        if (error) throw new Error(`delete: ${error.message}`);
        return jsonResponse({ ok: true });
      }

      default:
        return jsonResponse({ error: "Unknown action." }, 400);
    }
  } catch (err) {
    if (err instanceof GoogleAuthError) return await markNeedsReconnect();
    // Never include Google's response or any token in what's logged or returned.
    console.error(`google-calendar ${body.action} failed for user ${userId}: ${String(err)}`);
    return jsonResponse({ ok: false, reason: "error" }, 500);
  }
});
