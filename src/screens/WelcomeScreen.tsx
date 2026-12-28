import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../lib/AuthContext";
import { connectGoogle, fetchGoogleStatus } from "../lib/googleCalendar";
import { googleSignInAvailable } from "../lib/googleSignIn";
import { refreshHabitReminders } from "../lib/habitReminders";
import { createHabit, fetchHabits } from "../lib/habitsApi";
import { HABIT_SUGGESTIONS, hasHabitTitled } from "../lib/habitSuggestions";
import { healthAvailable, requestHealthAccess } from "../lib/health";
import { finalizeHabit } from "../lib/habits";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { HabitDraft } from "../types/habit";
import SkyScreen from "../components/SkyScreen";
import { useSky } from "../lib/SkyContext";
import { skyChip } from "../lib/sky";

type Step = "calendar" | "permissions" | "habits";
type Permission = "unknown" | "on" | "off" | "blocked";

const SUGGESTIONS = HABIT_SUGGESTIONS.flatMap((group) => group.habits);

function asPermission(result: { status: string; canAskAgain: boolean }): Permission {
  if (result.status === "granted") return "on";
  return result.canAskAgain ? "off" : "blocked";
}

// What a new account sees first. Every step can be skipped, and everything here
// can be changed later.
export default function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { sky } = useSky();
  const { session } = useAuth();
  const email = session?.user.app_metadata?.provider === "google" ? session.user.email : undefined;
  // Calendar needs a build that can sign in with Google.
  const [steps] = useState<Step[]>(() =>
    googleSignInAvailable() ? ["calendar", "permissions", "habits"] : ["permissions", "habits"]
  );
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const next = () => (index + 1 < steps.length ? setIndex(index + 1) : onDone());

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // --- Calendar
  const [calendar, setCalendar] = useState<{ connected: boolean; email: string | null }>({ connected: false, email: null });
  useEffect(() => {
    fetchGoogleStatus().then((status) => {
      if (status?.connected) setCalendar(status);
    });
  }, []);

  async function connect() {
    setError(null);
    setBusy(true);
    const result = await connectGoogle(email);
    setBusy(false);
    if (result.ok) setCalendar({ connected: true, email: result.email });
    else if (result.reason !== "cancelled") setError("Couldn't connect. Try again, or do this later in Profile.");
  }

  // --- Permissions
  const [notifications, setNotifications] = useState<Permission>("unknown");
  const [location, setLocation] = useState<Permission>("unknown");
  const checkPermissions = useCallback(() => {
    Notifications.getPermissionsAsync().then((r) => setNotifications(asPermission(r))).catch(() => {});
    Location.getForegroundPermissionsAsync().then((r) => setLocation(asPermission(r))).catch(() => {});
  }, []);
  useEffect(() => {
    checkPermissions();
    // Coming back from Settings.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") checkPermissions();
    });
    return () => subscription.remove();
  }, [checkPermissions]);

  async function allow(permission: Permission, request: () => Promise<unknown>) {
    if (permission === "blocked") {
      Linking.openSettings();
      return;
    }
    await request().catch(() => {});
    checkPermissions();
  }

  // --- Habits
  const [existing, setExisting] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    fetchHabits().then(({ data }) => {
      if (data) setExisting(data.map((h) => h.title));
    });
  }, []);

  function toggle(title: string) {
    setPicked((list) => (list.includes(title) ? list.filter((t) => t !== title) : [...list, title]));
  }

  const chosen = SUGGESTIONS.filter((s) => picked.includes(s.draft.title));
  const usesHealth = healthAvailable() && chosen.some((s) => s.draft.health_metric);

  async function addHabits() {
    setError(null);
    setBusy(true);
    const added: HabitDraft[] = [];
    for (const { draft } of chosen) {
      const { health_metric, health_goal, ...plain } = draft;
      const habit = finalizeHabit(healthAvailable() ? draft : plain);
      const { error: failure } = await createHabit(habit);
      if (failure) break;
      added.push(habit);
    }
    const metrics = added.flatMap((h) => h.health_metric ?? []);
    if (metrics.length > 0) await requestHealthAccess(metrics);
    if (added.length > 0) refreshHabitReminders();
    setBusy(false);
    if (added.length === chosen.length) {
      next();
      return;
    }
    // Keep what's left ticked, so trying again doesn't add any twice.
    const titles = added.map((h) => h.title);
    setExisting((list) => [...list, ...titles]);
    setPicked((list) => list.filter((t) => !titles.includes(t)));
    setError("Couldn't add all of them. Check your connection and try again.");
  }

  const primary =
    step === "calendar"
      ? calendar.connected
        ? { label: "Continue", onPress: next }
        : { label: "Connect Google Calendar", onPress: connect }
      : step === "permissions"
        ? { label: "Continue", onPress: next }
        : chosen.length > 0
          ? { label: `Add ${chosen.length} ${chosen.length === 1 ? "habit" : "habits"}`, onPress: addHabits }
          : { label: "Finish", onPress: next };

  return (
    <SkyScreen style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.top}>
        <View
          style={styles.dots}
          accessible
          accessibilityLabel={`Step ${index + 1} of ${steps.length}`}
        >
          {steps.map((s, i) => (
            <View key={s} style={[styles.dot, { backgroundColor: sky.ink }, i > index && styles.dotOff]} />
          ))}
        </View>
        <Pressable
          onPress={() => {
            setError(null);
            next();
          }}
          disabled={busy}
          hitSlop={12}
          accessibilityRole="button"
        >
          <Text style={[styles.skip, { color: sky.muted }]}>Skip</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {step === "calendar" && (
          <>
            <Ionicons name="calendar-outline" size={40} color={sky.ink} />
            <Text style={[styles.title, { color: sky.ink }]}>Bring your calendar</Text>
            <Text style={[styles.body, { color: sky.muted }]}>
              Your Google events show next to your tasks and in your morning summary. Aidha can only read them.
            </Text>
            {calendar.connected && (
              <View style={styles.connected}>
                <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                <Text style={styles.connectedText}>Connected{calendar.email ? ` to ${calendar.email}` : ""}</Text>
              </View>
            )}
          </>
        )}

        {step === "permissions" && (
          <>
            <Ionicons name="notifications-outline" size={40} color={sky.ink} />
            <Text style={[styles.title, { color: sky.ink }]}>Know when to leave</Text>
            <Text style={[styles.body, { color: sky.muted }]}>
              Aidha reminds you about what's coming, and works out when to head out from where you are.
            </Text>
            <View style={styles.card}>
              <PermissionRow
                title="Notifications"
                detail="Reminders and check-ins"
                permission={notifications}
                onPress={() => allow(notifications, () => Notifications.requestPermissionsAsync())}
              />
              <View style={styles.divider} />
              <PermissionRow
                title="Location"
                detail="Travel time for “leave by” alerts"
                permission={location}
                onPress={() => allow(location, () => Location.requestForegroundPermissionsAsync())}
              />
            </View>
          </>
        )}

        {step === "habits" && (
          <>
            <Ionicons name="flame-outline" size={40} color={sky.ink} />
            <Text style={[styles.title, { color: sky.ink }]}>Pick a few habits</Text>
            <Text style={[styles.body, { color: sky.muted }]}>Start small. Two or three is plenty, and you can change them any time.</Text>
            <View style={styles.chips}>
              {SUGGESTIONS.map(({ emoji, draft }) => {
                const have = hasHabitTitled(existing, draft.title);
                const on = picked.includes(draft.title);
                return (
                  <Pressable
                    key={draft.title}
                    onPress={() => toggle(draft.title)}
                    disabled={have || busy}
                    style={[styles.chip, on && styles.chipOn, have && styles.chipHave]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on || have, disabled: have }}
                  >
                    <Text style={styles.chipText}>
                      {emoji} {draft.title}
                    </Text>
                    {(on || have) && <Ionicons name="checkmark" size={16} color={colors.accent} />}
                  </Pressable>
                );
              })}
            </View>
            {usesHealth && <Text style={[styles.note, { color: sky.muted }]}>Some of these can check themselves off from Apple Health.</Text>}
          </>
        )}

        {error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>

      <Pressable
        onPress={primary.onPress}
        disabled={busy}
        style={[styles.button, busy && styles.buttonBusy]}
        accessibilityRole="button"
      >
        {busy ? <ActivityIndicator color={colors.onSurfaceInverse} /> : <Text style={styles.buttonText}>{primary.label}</Text>}
      </Pressable>
    </SkyScreen>
  );
}

function PermissionRow({
  title,
  detail,
  permission,
  onPress,
}: {
  title: string;
  detail: string;
  permission: Permission;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDetail}>{detail}</Text>
      </View>
      {permission === "on" ? (
        <Ionicons name="checkmark-circle" size={24} color={colors.success} accessibilityLabel={`${title} is on`} />
      ) : (
        permission !== "unknown" && (
          <Pressable onPress={onPress} style={styles.allow} hitSlop={8} accessibilityRole="button">
            <Text style={styles.allowText}>{permission === "blocked" ? "Open Settings" : "Turn on"}</Text>
          </Pressable>
        )
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: {
    paddingHorizontal: 24,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 32,
  },
  dots: {
    flexDirection: "row",
    gap: 6,
  },
  dot: {
    width: 22,
    height: 4,
    borderRadius: radius.pill,
  },
  dotOff: {
    opacity: 0.3,
  },
  skip: {
    fontSize: type.body,
    color: colors.textSecondary,
  },
  content: {
    paddingTop: 32,
    paddingBottom: 24,
  },
  title: {
    fontSize: type.heading,
    fontWeight: "700",
    color: colors.textPrimary,
    marginTop: 16,
  },
  body: {
    fontSize: type.large,
    lineHeight: 24,
    color: colors.textSecondary,
    marginTop: 8,
    marginBottom: 24,
  },
  connected: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  connectedText: {
    flex: 1,
    fontSize: type.body,
    color: colors.textPrimary,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    paddingHorizontal: 16,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 68,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: type.large,
    color: colors.textPrimary,
  },
  rowDetail: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  allow: {
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  allowText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  chipHave: {
    opacity: 0.5,
  },
  chipText: {
    fontSize: type.body,
    color: colors.textPrimary,
  },
  note: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 16,
  },
  error: {
    ...skyChip(colors),
    color: colors.danger,
    marginTop: 16,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonBusy: {
    opacity: 0.6,
  },
  buttonText: {
    color: colors.onSurfaceInverse,
    fontSize: type.large,
    fontWeight: "600",
  },
});
