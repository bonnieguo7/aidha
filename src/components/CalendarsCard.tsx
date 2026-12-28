import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Linking, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import {
  getCalendarAccess,
  listDeviceCalendars,
  requestCalendarAccess,
  saveShownCalendars,
  type CalendarAccess,
  type DeviceCalendar,
} from "../lib/deviceCalendar";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// Profile's calendar settings: connect the phone's calendars, then choose which
// ones show in Aidha. The list stays folded away once set up.
export default function CalendarsCard() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [access, setAccess] = useState<CalendarAccess | null>(null);
  const [calendars, setCalendars] = useState<DeviceCalendar[]>([]);
  const [isOpen, setIsOpen] = useState(false);

  const load = useCallback(async () => {
    const next = await getCalendarAccess();
    setCalendars(next === "granted" ? await listDeviceCalendars().catch(() => []) : []);
    setAccess(next);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function connect() {
    if (access === "denied") {
      Linking.openSettings();
      return;
    }
    if ((await requestCalendarAccess()) === "granted") setIsOpen(true);
    load();
  }

  function setShown(id: string, shown: boolean) {
    const next = calendars.map((c) => (c.id === id ? { ...c, shown } : c));
    setCalendars(next);
    saveShownCalendars(next);
  }

  if (access === null) return null;

  const shownCount = calendars.filter((c) => c.shown).length;
  const subtitle = {
    unavailable: "Needs the newest version of the app. Install an updated build to connect your calendars.",
    undetermined: "See your iPhone calendars (including Google and Outlook) next to your tasks. Read-only.",
    denied: "Calendar access is off. Turn it on for Aidha in Settings.",
    granted: `${shownCount} of ${calendars.length} shown. Read-only, and kept on this phone.`,
  }[access];

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Your calendars</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>

      {(access === "undetermined" || access === "denied") && (
        <Pressable style={styles.button} onPress={connect} accessibilityRole="button">
          <Text style={styles.buttonText}>{access === "denied" ? "Open Settings" : "Connect calendars"}</Text>
        </Pressable>
      )}

      {access === "granted" && (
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
                <View style={styles.flex}>
                  <Text style={styles.calendarTitle}>{c.title}</Text>
                  {c.account && <Text style={styles.account}>{c.account}</Text>}
                </View>
                <Switch
                  value={c.shown}
                  onValueChange={(shown) => setShown(c.id, shown)}
                  trackColor={{ true: colors.accent }}
                  accessibilityLabel={`Show ${c.title}`}
                />
              </View>
            ))}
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
  button: {
    alignSelf: "flex-start",
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 12,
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
  flex: {
    flex: 1,
  },
  calendarTitle: {
    fontSize: type.body,
    color: colors.textPrimary,
  },
  account: {
    fontSize: type.caption,
    color: colors.textMuted,
  },
});
