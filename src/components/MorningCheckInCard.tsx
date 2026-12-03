import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { EditorActions, SegmentedControl } from "./FieldEditorUI";
import TimePickerField from "./TimePickerField";
import { CHECK_IN_SLOTS, type CheckInLevel } from "../lib/checkIns";
import { refreshHabitReminders } from "../lib/habitReminders";
import { formatReminderTime } from "../lib/habits";
import { localIsoNow } from "../lib/localDatetime";
import {
  checkinStatus,
  deviceTimezone,
  fetchCheckinSettings,
  fetchLatestMorningMessage,
  previewMorningMessage,
  saveCheckinSettings,
  type CheckinSettings,
  type MorningMessage,
} from "../lib/morningCheckin";
import { ensureNotificationPermission } from "../lib/notifications";
import { colors } from "../lib/theme";

const POLL_MS = 15_000;

// The Profile's morning check-in: turn the daily summary on or off, choose its
// time, and read what it says. Texting isn't connected yet, so the app is where
// it can be read for now.
export default function MorningCheckInCard({
  userId,
  reloadToken,
}: {
  userId: string;
  // Changes when the screen is pulled to refresh.
  reloadToken: number;
}) {
  const [settings, setSettings] = useState<CheckinSettings | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [written, setWritten] = useState<MorningMessage | null>(null);
  const [failed, setFailed] = useState(false);
  // Once today's summary exists it's what's shown; "Right now" is the other tab.
  const [showPreview, setShowPreview] = useState(false);
  // The summary's text is long, so it stays folded away until asked for.
  const [isOpen, setIsOpen] = useState(false);
  // Ticks while waiting for today's summary, so the card updates by itself.
  const [, setTick] = useState(0);
  const isFocused = useIsFocused();
  const [isEditingTime, setIsEditingTime] = useState(false);
  const [timeDraft, setTimeDraft] = useState("08:00");
  const [saving, setSaving] = useState(false);
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    const [nextSettings, latest, nextPreview] = await Promise.all([
      fetchCheckinSettings(),
      fetchLatestMorningMessage(),
      previewMorningMessage(),
    ]);
    if (id !== loadId.current) return;
    setFailed(!nextSettings);
    setSettings(nextSettings);
    setWritten(latest && latest.local_date === localIsoNow().slice(0, 10) ? latest : null);
    setPreview(nextPreview);
    // Keep the stored time zone current, so 8 AM means 8 AM wherever the phone is.
    if (nextSettings?.enabled && nextSettings.timezone !== deviceTimezone()) {
      saveCheckinSettings(userId, nextSettings);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    if (reloadToken > 0) load();
  }, [reloadToken, load]);

  const writtenAt = written
    ? new Date(written.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : null;
  const status = settings?.enabled ? checkinStatus(settings.send_time, localIsoNow().slice(0, 16), writtenAt) : null;
  const waiting = status?.waiting ?? false;

  // While today's summary is still to come and the screen is open, look for it
  // every few seconds instead of leaving the user to pull to refresh.
  useEffect(() => {
    if (!waiting || !isFocused) return;
    const timer = setInterval(async () => {
      const latest = await fetchLatestMorningMessage();
      if (latest && latest.local_date === localIsoNow().slice(0, 10)) setWritten(latest);
      setTick((n) => n + 1);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, isFocused]);

  async function save(change: Partial<CheckinSettings>): Promise<boolean> {
    if (!settings) return false;
    // Turning either kind of check-in on needs permission to notify.
    if (change.enabled || (change.check_ins && change.check_ins !== "off")) {
      const granted = await ensureNotificationPermission();
      if (!granted) {
        Alert.alert(
          "Notifications are off",
          "Your choice is saved, but nothing will pop up until notifications are turned on for Aidha in Settings."
        );
      }
    }
    const next = { ...settings, ...change };
    setSettings(next);
    setSaving(true);
    loadId.current += 1; // A load already under way would bring back the old value.
    const error = await saveCheckinSettings(userId, next);
    setSaving(false);
    if (error) {
      setSettings(settings);
      Alert.alert("Couldn't save", error);
      return false;
    }
    refreshHabitReminders();
    return true;
  }

  if (failed) {
    return (
      <Pressable style={styles.card} onPress={load} accessibilityRole="button">
        <Text style={styles.error}>Couldn't load the morning check-in. Tap to try again.</Text>
      </Pressable>
    );
  }
  if (!settings) {
    return (
      <View style={[styles.card, styles.loading]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const time = formatReminderTime(settings.send_time) ?? settings.send_time;
  const checkInTimes = CHECK_IN_SLOTS[settings.check_ins].map((slot) => formatReminderTime(slot.time));
  const shown = written && !showPreview ? written.body : preview;

  return (
    <>
    <View style={[styles.card, styles.checkInsCard]}>
      <Text style={styles.title}>Check-ins through the day</Text>
      <Text style={styles.subtitle}>A short nudge about the habits still open. Tap one to tick things off.</Text>
      <View style={styles.levels}>
        <SegmentedControl
          compact
          options={[
            { label: "Off", value: "off" as CheckInLevel },
            { label: "Light", value: "light" as CheckInLevel },
            { label: "Normal", value: "normal" as CheckInLevel },
            { label: "Often", value: "often" as CheckInLevel },
          ]}
          value={settings.check_ins}
          onChange={(check_ins) => {
            save({ check_ins });
          }}
        />
      </View>
      <Text style={styles.note}>
        {settings.check_ins === "off"
          ? "Off. Each habit's own reminder is used instead."
          : `Around ${checkInTimes.join(", ")} - later if you're in an event, and skipped when there's nothing left. Habit reminders are paused; task and "time to leave" reminders still work.`}
      </Text>
    </View>

    <View style={styles.card}>
      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Text style={styles.title}>Morning summary</Text>
          <Text style={styles.subtitle}>{status ? status.text : "Your day, once each morning."}</Text>
        </View>
        <Switch
          value={settings.enabled}
          onValueChange={(enabled) => {
            save({ enabled });
          }}
          disabled={saving}
          trackColor={{ true: colors.accent }}
          accessibilityLabel="Morning summary"
        />
      </View>

      {settings.enabled && (
        <>
          <Pressable
            style={styles.line}
            onPress={() => {
              setTimeDraft(settings.send_time);
              setIsEditingTime((open) => !open);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Time, ${time}`}
          >
            <Text style={styles.lineLabel}>Time</Text>
            <Text style={styles.lineValue}>{time}</Text>
            <Ionicons name={isEditingTime ? "chevron-up" : "chevron-forward"} size={16} color={colors.textMuted} />
          </Pressable>
          {isEditingTime && (
            <View style={styles.editor}>
              <TimePickerField value={timeDraft} onChange={setTimeDraft} />
              <EditorActions
                onSave={async () => {
                  if (await save({ send_time: timeDraft })) setIsEditingTime(false);
                }}
                onCancel={() => setIsEditingTime(false)}
                saving={saving}
              />
            </View>
          )}
        </>
      )}

      <Pressable
        style={styles.line}
        onPress={() => setIsOpen((open) => !open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <Text style={styles.lineLabel}>{written ? "Read today's summary" : "Preview"}</Text>
        <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={16} color={colors.textMuted} />
      </Pressable>

      {isOpen && (
        <>
          {written && (
            <View style={styles.tabs}>
              {[false, true].map((isPreview) => (
                <Pressable
                  key={String(isPreview)}
                  onPress={() => setShowPreview(isPreview)}
                  style={[styles.tab, showPreview === isPreview && styles.tabActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: showPreview === isPreview }}
                >
                  <Text style={[styles.tabText, showPreview === isPreview && styles.tabTextActive]}>
                    {isPreview ? "Preview now" : `Written ${writtenAt}`}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={styles.bubble}>
            <Text style={styles.bubbleText} selectable>
              {shown ?? "Couldn't build a preview. Pull down to try again."}
            </Text>
          </View>
        </>
      )}
    </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  loading: {
    paddingVertical: 28,
  },
  flex: {
    flex: 1,
  },
  error: {
    color: colors.danger,
    fontSize: 14,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  checkInsCard: {
    marginBottom: 12,
  },
  levels: {
    marginTop: 12,
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
    marginTop: 10,
  },
  // A compact settings line inside the card.
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 11,
    marginTop: 11,
  },
  lineLabel: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: "500",
  },
  lineValue: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  editor: {
    marginTop: 4,
  },
  tabs: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  tabText: {
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: "500",
  },
  tabTextActive: {
    color: colors.onSurfaceInverse,
  },
  // Drawn like an incoming text, which is what it will become.
  bubble: {
    alignSelf: "flex-start",
    backgroundColor: colors.surfaceAlt,
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    maxWidth: "100%",
    marginTop: 10,
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
});
