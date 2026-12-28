import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import {
  connectGoogle,
  disconnectGoogle,
  fetchGoogleStatus,
  googleClientId,
  lastGoogleProblem,
  listGoogleCalendars,
  setGoogleCalendarShown,
  type GoogleCalendarChoice,
  type GoogleStatus,
} from "../lib/googleCalendar";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// Profile's Google Calendar connection. Aidha reads the calendar on its server
// (so the morning summary can include it) with read-only access, and the user
// can disconnect at any time.
export default function GoogleCalendarCard() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  // Undefined while first checking; null if the check failed.
  const [status, setStatus] = useState<GoogleStatus | null | undefined>(undefined);
  const [calendars, setCalendars] = useState<GoogleCalendarChoice[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const next = await fetchGoogleStatus(true);
    setStatus(next);
    if (next?.connected && !next.needsReconnect) setCalendars((await listGoogleCalendars()) ?? []);
    else setCalendars([]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function connect() {
    setBusy(true);
    const result = await connectGoogle();
    setBusy(false);
    if (result.ok) {
      setIsOpen(true);
    } else if (result.reason === "unavailable") {
      Alert.alert("Update needed", "Connecting Google needs the newest version of the app. Install an updated build.");
    } else if (result.reason === "failed") {
      Alert.alert("Couldn't connect", "Google Calendar didn't connect. Please try again.");
    }
    load();
  }

  function disconnect() {
    Alert.alert(
      "Disconnect Google Calendar?",
      "Aidha will stop reading your calendar and forget the connection. Your Google events won't show here or in your morning summary.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            const done = await disconnectGoogle();
            setBusy(false);
            if (!done) Alert.alert("Couldn't disconnect", "Please check your connection and try again.");
            load();
          },
        },
      ]
    );
  }

  function setShown(id: string, shown: boolean) {
    setCalendars((list) => list.map((c) => (c.id === id ? { ...c, shown } : c)));
    setGoogleCalendarShown(id, shown).then((saved) => {
      if (!saved) {
        // Put it back so the switch doesn't claim something that didn't save.
        setCalendars((list) => list.map((c) => (c.id === id ? { ...c, shown: !shown } : c)));
        Alert.alert("Couldn't save", "Please check your connection and try again.");
      }
    });
  }

  // A release build without a Google client has nothing to offer. While
  // developing, say so, rather than leaving it unclear why the card is missing.
  if (!googleClientId()) {
    if (!__DEV__) return null;
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Google Calendar</Text>
        <Text style={[styles.subtitle, styles.warning]}>No Google client ID reached this app.</Text>
      </View>
    );
  }

  if (status === undefined) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Google Calendar</Text>
        <Text style={styles.subtitle}>Checking your connection…</Text>
      </View>
    );
  }

  if (status === null) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Google Calendar</Text>
        <Text style={[styles.subtitle, styles.warning]}>
          Couldn't check your connection. {lastGoogleProblem()}
        </Text>
        <Pressable style={styles.button} onPress={load} accessibilityRole="button">
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  const shownCount = calendars.filter((c) => c.shown).length;
  const subtitle = status.needsReconnect
    ? "Google stopped allowing access. Reconnect to see your events again."
    : status.connected
      ? `${status.email ?? "Connected"}${calendars.length > 0 ? ` · ${shownCount} of ${calendars.length} calendars shown` : ""}`
      : "See your Google events next to your tasks and in your morning summary. Read-only.";

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Google Calendar</Text>
      <Text style={[styles.subtitle, status.needsReconnect && styles.warning]}>{subtitle}</Text>

      {(!status.connected || status.needsReconnect) && (
        <Pressable
          style={[styles.button, busy && styles.disabled]}
          onPress={connect}
          disabled={busy}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator color={colors.onSurfaceInverse} />
          ) : (
            <Text style={styles.buttonText}>{status.needsReconnect ? "Reconnect Google" : "Connect Google Calendar"}</Text>
          )}
        </Pressable>
      )}

      {status.connected && !status.needsReconnect && (
        <>
          <Pressable
            style={styles.line}
            onPress={() => setIsOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityState={{ expanded: isOpen }}
          >
            <Text style={styles.lineLabel}>Choose calendars</Text>
            <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={16} color={colors.textMuted} />
          </Pressable>
          {isOpen &&
            calendars.map((c) => (
              <View key={c.id} style={styles.calendarRow}>
                <View style={[styles.swatch, { backgroundColor: c.color ?? colors.textMuted }]} />
                <Text style={styles.calendarTitle} numberOfLines={1}>
                  {c.title}
                </Text>
                <Switch
                  value={c.shown}
                  onValueChange={(shown) => setShown(c.id, shown)}
                  trackColor={{ true: colors.accent }}
                  accessibilityLabel={`Show ${c.title}`}
                />
              </View>
            ))}
          <Pressable onPress={disconnect} disabled={busy} hitSlop={8} accessibilityRole="button" style={styles.disconnect}>
            <Text style={styles.disconnectText}>Disconnect</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  title: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: type.caption,
    lineHeight: 18,
    color: colors.textSecondary,
    marginTop: 2,
  },
  warning: {
    color: colors.warning,
    fontWeight: "600",
  },
  button: {
    alignSelf: "flex-start",
    minWidth: 120,
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 12,
  },
  disabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: colors.onSurfaceInverse,
    fontSize: type.body,
    fontWeight: "600",
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 11,
    marginTop: 11,
  },
  lineLabel: {
    flex: 1,
    fontSize: type.body,
    fontWeight: "500",
    color: colors.textPrimary,
  },
  calendarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
  },
  calendarTitle: {
    flex: 1,
    fontSize: type.body,
    color: colors.textPrimary,
  },
  disconnect: {
    alignSelf: "flex-start",
    marginTop: 14,
  },
  disconnectText: {
    fontSize: type.body,
    color: colors.danger,
  },
});
