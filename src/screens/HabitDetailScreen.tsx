import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import HabitCalendar from "../components/HabitCalendar";
import HabitFields from "../components/HabitFields";
import HabitTimerPanel from "../components/HabitTimerPanel";
import { timerMinutes } from "../lib/habitDuration";
import { amountParts, countToOffer, habitAmount } from "../lib/habitAmount";
import { clearTimer, startTimer, subscribeTimers, useHabitTimer } from "../lib/habitTimer";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import { refreshHabitReminders } from "../lib/habitReminders";
import { healthAvailable, readHealthDay } from "../lib/health";
import { HEALTH_METRICS, goalFor, readingLabel } from "../lib/healthHabits";
import { syncHealthHabits } from "../lib/healthSync";
import {
  changedFields,
  checkinTimeFor,
  dayKey,
  finalizeHabit,
  habitProgress,
  latestCheckinThisPeriod,
  periodPhrase,
  progressLabel,
  streakLabel,
} from "../lib/habits";
import { addCheckin, archiveHabit, fetchHabitCheckins, removeCheckin, updateHabit } from "../lib/habitsApi";
import { statusesFor } from "../lib/useHabits";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { TasksStackParamList } from "../navigation/types";
import type { HabitCheckin, HabitDraft, HabitRow } from "../types/habit";
import SkyScreen from "../components/SkyScreen";
import { useSky } from "../lib/SkyContext";
import { skyChip } from "../lib/sky";

type Props = NativeStackScreenProps<TasksStackParamList, "HabitDetail">;


function lookbackStart(): Date {
  const now = new Date();
  return new Date(now.getFullYear() - 1, now.getMonth(), 1);
}


// One habit: how it's going, its streak, a check-in button, a calendar of its
// history and its settings. Tapping a day in the calendar shows the same screen
// for that day, where it can be checked off or undone.
export default function HabitDetailScreen({ route, navigation }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { recordCheckin, recordHabitPiece, recordCheckinRemoved, refresh: refreshAccomplishments } = useAccomplishments();
  const [habit, setHabit] = useState<HabitRow>(route.params.habit);
  const [checkins, setCheckins] = useState<HabitCheckin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  // The earlier day being looked at; null for today.
  const [selected, setSelected] = useState<Date | null>(null);
  const scroll = useRef<ScrollView>(null);
  const { sky } = useSky();
  const loadId = useRef(0);
  // Changes show at once and are written one after another: what's on screen,
  // and what the database last confirmed.
  const latest = useRef<HabitRow>(route.params.habit);
  const saved = useRef<HabitRow>(route.params.habit);
  const writes = useRef<Promise<void>>(Promise.resolve());
  // Changes once a new Health link or goal is stored, so it's checked then.
  const [savedLink, setSavedLink] = useState(`${route.params.habit.health_metric}:${route.params.habit.health_goal}`);
  const [titleDraft, setTitleDraft] = useState(route.params.habit.title);
  // What Apple Health has, and for which day; null value if it couldn't be read.
  const [reading, setReading] = useState<{ day: string; value: number | null } | null>(null);
  // Bumped after a sync, so the reading is taken again.
  const [healthSynced, setHealthSynced] = useState(0);
  const shownDay = dayKey(selected ?? new Date());
  const { timer, left } = useHabitTimer(habit.id);
  const minutes = timerMinutes(habit);

  useLayoutEffect(() => {
    navigation.setOptions({ title: "Habit" });
  }, [navigation]);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    const rows = await fetchHabitCheckins(lookbackStart(), habit.id);
    if (id !== loadId.current) return;
    if (!rows) {
      setError("Couldn't load this habit's check-ins.");
      return;
    }
    setError(null);
    setCheckins(rows);
    return rows;
  }, [habit.id]);

  // A timer that ran out has checked the habit off.
  useEffect(
    () =>
      subscribeTimers(async (checkedOff) => {
        if (checkedOff !== latest.current.id) return;
        const rows = await load();
        // HabitTimerSweep shows the piece, wherever the app is.
        if (rows) recordCheckin(latest.current, statusesFor([latest.current], rows, new Date())[0].progress, { piece: false });
      }),
    [load, recordCheckin]
  );

  const syncHealth = useCallback(async () => {
    if (!saved.current.health_metric || !healthAvailable()) return;
    if (await syncHealthHabits()) {
      refreshAccomplishments();
      await load();
    }
    setHealthSynced((n) => n + 1);
    // savedLink is listed so that linking, or a new goal, checks again.
  }, [savedLink, load, refreshAccomplishments]);

  useFocusEffect(
    useCallback(() => {
      load().then(syncHealth);
    }, [load, syncHealth])
  );

  useEffect(() => {
    if (!habit.health_metric || !healthAvailable()) return;
    let current = true;
    readHealthDay(habit.health_metric, selected ?? new Date()).then((value) => {
      if (current) setReading({ day: shownDay, value });
    });
    return () => {
      current = false;
    };
  }, [shownDay, habit.health_metric, healthSynced]);

  const status = useMemo(
    () => (checkins ? statusesFor([habit], checkins, new Date())[0] : null),
    [habit, checkins]
  );

  // Already done some other way, say from the list: the timer has no job left.
  const doneAlready = Boolean(status?.progress.met);
  const hasTimer = timer !== null;
  useEffect(() => {
    if (doneAlready && hasTimer) clearTimer(habit.id);
  }, [doneAlready, hasTimer, habit.id]);

  async function handleCheckIn() {
    if (!checkins || isCheckingIn) return;
    setIsCheckingIn(true);
    const { data, error: insertError } = await addCheckin(habit.id);
    setIsCheckingIn(false);
    if (insertError || !data) {
      Alert.alert("Couldn't check in", insertError ?? "Please try again.");
      return;
    }
    loadId.current += 1;
    const next = [...checkins, data];
    setCheckins(next);
    recordCheckin(habit, statusesFor([habit], next, new Date())[0].progress);
    refreshHabitReminders();
    // Marked complete by hand, so there's nothing left to time.
    clearTimer(habit.id);
  }

  // Removes a check-in and updates everything that depends on it.
  async function removeAndUpdate(checkin: HabitCheckin) {
    const removeError = await removeCheckin(checkin.id);
    if (removeError) {
      Alert.alert("Couldn't remove it", removeError);
      return;
    }
    loadId.current += 1;
    setCheckins((prev) => (prev ?? []).filter((c) => c.id !== checkin.id));
    recordCheckinRemoved();
    refreshHabitReminders();
  }

  // For a mis-tap: takes back this period's latest check-in straight away.
  async function handleUndoLast() {
    const latest = checkins ? latestCheckinThisPeriod(habit.cadence, checkins, new Date()) : null;
    if (!latest || isCheckingIn) return;
    setIsCheckingIn(true);
    await removeAndUpdate(latest);
    setIsCheckingIn(false);
  }

  // Checks the habit off for an earlier day.
  async function checkInOn(day: Date) {
    if (!checkins || isCheckingIn) return;
    setIsCheckingIn(true);
    const { data, error: insertError } = await addCheckin(habit.id, checkinTimeFor(day, new Date()));
    setIsCheckingIn(false);
    if (insertError || !data) {
      Alert.alert("Couldn't check it off", insertError ?? "Please try again.");
      return;
    }
    loadId.current += 1;
    setCheckins((prev) => [...(prev ?? []), data]);
    // Not today's count, so no "done today" toast - just the piece, and bring
    // the Profile numbers and reminders up to date.
    recordHabitPiece(habit.id, new Date(data.completed_at));
    refreshAccomplishments();
    refreshHabitReminders();
  }

  // Takes back the latest check-in on an earlier day.
  async function uncheckOn(day: Date) {
    const latest = (checkins ?? [])
      .filter((c) => dayKey(new Date(c.completed_at)) === dayKey(day))
      .sort((a, b) => (a.completed_at < b.completed_at ? 1 : -1))[0];
    if (!latest || isCheckingIn) return;
    setIsCheckingIn(true);
    await removeAndUpdate(latest);
    setIsCheckingIn(false);
  }

  function selectDay(day: Date) {
    setSelected(dayKey(day) === dayKey(new Date()) ? null : day);
    // The calendar is below what changes.
    scroll.current?.scrollTo({ y: 0, animated: true });
  }

  function handleChange(patch: Partial<HabitDraft>) {
    const before = latest.current;
    const next = finalizeHabit({ ...before, ...patch });
    if (!next.title) return;
    const changes = changedFields(before, next);
    if (Object.keys(changes).length === 0) return;
    // A new link or a new goal means going back over the history. Days already
    // counted are forgotten only when what's measured changes.
    const relinked = "health_metric" in changes;
    const extra = {
      ...(relinked || ("health_goal" in changes && next.health_metric) ? { health_since: null } : {}),
      ...(relinked ? { health_checked_days: [] } : {}),
    };
    latest.current = { ...before, ...changes, ...extra };
    setHabit(latest.current);

    writes.current = writes.current.then(async () => {
      const { data, error: updateError } = await updateHabit(before.id, { ...changes, ...extra });
      if (updateError || !data) {
        latest.current = saved.current;
        setHabit(saved.current);
        setTitleDraft(saved.current.title);
        Alert.alert("Couldn't save", updateError ?? "Please try again.");
        return;
      }
      saved.current = data;
      setSavedLink(`${data.health_metric}:${data.health_goal}`);
      refreshHabitReminders();
    });
  }

  function commitTitle() {
    if (!titleDraft.trim()) setTitleDraft(latest.current.title);
    else handleChange({ title: titleDraft });
  }

  // Leaving while still typing the title saves it.
  const commitTitleRef = useRef(() => {});
  commitTitleRef.current = commitTitle;
  useEffect(() => navigation.addListener("beforeRemove", () => commitTitleRef.current()), [navigation]);

  function handleDelete() {
    Alert.alert(
      "Delete this habit?",
      "It'll disappear from your lists and stop reminding you. What you've already done still counts on your Profile.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const deleteError = await archiveHabit(habit.id);
            if (deleteError) {
              Alert.alert("Couldn't delete it", deleteError);
              return;
            }
            clearTimer(habit.id);
            refreshHabitReminders();
            navigation.goBack();
          },
        },
      ]
    );
  }

  // An earlier day's numbers are those of the day, week or month it falls in,
  // with the streak as it stood then.
  const progress =
    selected && checkins
      ? habitProgress(
          habit,
          checkins.map((c) => c.completed_at),
          selected,
          lookbackStart()
        )
      : status?.progress;
  const healthValue = reading?.day === shownDay ? reading.value : null;
  const amount = progress ? habitAmount(habit, progress.met, healthValue) : null;
  // With something measured, the number below says it.
  const showsReading = amount !== null && healthValue !== null && healthValue > 0;
  const offeredCount = countToOffer(habit);
  const period = selected
    ? `that ${habit.cadence === "daily" ? "day" : habit.cadence === "weekly" ? "week" : "month"}`
    : periodPhrase(habit.cadence);
  const canUndo = selected
    ? (checkins ?? []).some((c) => dayKey(new Date(c.completed_at)) === shownDay)
    : (progress?.done ?? 0) > 0;

  return (
    <SkyScreen>
    <ScrollView
      ref={scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
    >
      <View style={styles.titleRow}>
        <TextInput
          style={[styles.title, { color: sky.ink }]}
          value={titleDraft}
          onChangeText={setTitleDraft}
          onBlur={commitTitle}
          multiline
          scrollEnabled={false}
          submitBehavior="blurAndSubmit"
          returnKeyType="done"
          accessibilityLabel="Habit name"
        />
        <Ionicons name="pencil" size={16} color={sky.ink} />
      </View>

      {selected && (
        <View style={styles.dayBar}>
          <Text style={[styles.dayName, { color: sky.ink }]}>
            {selected.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </Text>
          <Pressable onPress={() => setSelected(null)} hitSlop={8} accessibilityRole="button">
            <Text style={[styles.backToToday, { color: sky.ink }]}>Back to today</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.statusCard}>
        {!progress ? (
          error ? (
            <Text style={styles.error}>{error}</Text>
          ) : (
            <ActivityIndicator color={colors.accent} />
          )
        ) : (
          <>
            {habit.health_metric && (
              <View style={styles.health}>
                {!showsReading && (
                  <Text style={styles.healthText}>
                    {!healthAvailable()
                      ? "Apple Health needs the newest build of Aidha."
                      : reading?.day !== shownDay
                        ? "Reading Apple Health…"
                        : reading.value === null
                          ? "Couldn't read Apple Health just now."
                          : reading.value === 0
                            ? selected
                              ? "Nothing in Apple Health for that day."
                              : "Nothing in Apple Health yet today. If that's wrong, check Aidha's access in the Health app."
                            : readingLabel(habit.health_metric, reading.value, habit.health_goal, !selected)}
                  </Text>
                )}
                {HEALTH_METRICS[habit.health_metric].goal && reading?.day === shownDay && reading.value !== null && (
                  <View style={styles.track}>
                    <View
                      style={[
                        styles.fill,
                        { width: `${Math.min(100, (reading.value / goalFor(habit.health_metric, habit.health_goal)) * 100)}%` },
                      ]}
                    />
                  </View>
                )}
              </View>
            )}
            <View style={styles.statusRow}>
              <View style={styles.stat}>
                <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                  {amount ? amountParts(amount)[0] : `${progress.done}/${progress.target}`}
                  {amount && <Text style={styles.statOf}>{amountParts(amount)[1]}</Text>}
                </Text>
                <Text style={styles.statLabel}>
                  {amount ? `${amount.unit.charAt(0).toUpperCase()}${amount.unit.slice(1)}` : "Done"} {period}
                </Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>🔥 {progress.streak}</Text>
                <Text style={styles.statLabel}>{streakLabel(habit.cadence, progress.streak).split(" ")[1]} in a row</Text>
              </View>
            </View>
            {timer && !selected ? (
              <HabitTimerPanel timer={timer} left={left} busy={isCheckingIn} onComplete={handleCheckIn} />
            ) : (
              <>
              <Pressable
                onPress={() => (selected ? checkInOn(selected) : handleCheckIn())}
                disabled={progress.met || isCheckingIn}
                style={[styles.checkInButton, progress.met && styles.checkInButtonDone]}
                accessibilityRole="button"
              >
                {isCheckingIn ? (
                  <ActivityIndicator color={colors.onSurfaceInverse} />
                ) : (
                  <>
                    <Ionicons name="checkmark" size={18} color={progress.met ? colors.success : colors.onSurfaceInverse} />
                    <Text style={[styles.checkInText, progress.met && styles.checkInTextDone]}>
                      {progress.met ? (selected ? `Done ${period}` : progressLabel(habit.cadence, progress)) : "Check in"}
                    </Text>
                  </>
                )}
              </Pressable>
              {minutes !== null && !selected && !progress.met && (
                <Pressable
                  onPress={() => startTimer(habit, minutes)}
                  style={styles.timerButton}
                  accessibilityRole="button"
                >
                  <Ionicons name="timer-outline" size={18} color={colors.accent} />
                  <Text style={styles.timerText}>Start {minutes}-minute timer</Text>
                </Pressable>
              )}
              {canUndo && (
                <Pressable
                  onPress={() => (selected ? uncheckOn(selected) : handleUndoLast())}
                  disabled={isCheckingIn}
                  hitSlop={8}
                  style={styles.undoButton}
                  accessibilityRole="button"
                >
                  <Ionicons name="arrow-undo-outline" size={15} color={colors.textSecondary} />
                  <Text style={styles.undoText}>{progress.met ? "Uncheck" : "Undo last check-in"}</Text>
                </Pressable>
              )}
              </>
            )}
          </>
        )}
      </View>

      {offeredCount !== null && !selected && (
        <View style={styles.offer}>
          <View style={styles.offerBody}>
            <Text style={styles.offerTitle}>Count up to {offeredCount}?</Text>
            <Text style={styles.offerText}>
              Check in {offeredCount} times a day instead of once.
              {checkins && checkins.length > 0
                ? ` Days you've already done will show as 1 of ${offeredCount}, so your streak starts over.`
                : ""}
            </Text>
          </View>
          <Pressable
            onPress={() => handleChange({ target_count: offeredCount })}
            style={styles.offerButton}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Count up to ${offeredCount}`}
          >
            <Text style={styles.offerButtonText}>Turn on</Text>
          </Pressable>
        </View>
      )}

      {checkins && (
        <>
          <Text style={[styles.sectionTitle, { color: sky.ink }]}>History</Text>
          <HabitCalendar
            checkins={checkins}
            cadence={habit.cadence}
            target={habit.target_count}
            earliest={lookbackStart()}
            selectedDay={shownDay}
            onSelectDay={selectDay}
          />
        </>
      )}

      <Text style={[styles.sectionTitle, { color: sky.ink }]}>Settings</Text>
      <HabitFields habit={habit} onChange={handleChange} />

      <Pressable onPress={handleDelete} style={styles.deleteButton} accessibilityRole="button">
        <Ionicons name="trash-outline" size={16} color={colors.danger} />
        <Text style={styles.deleteText}>Delete habit</Text>
      </Pressable>
    </ScrollView>
    </SkyScreen>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 48,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  title: {
    flex: 1,
    fontSize: type.heading,
    fontWeight: "800",
    color: colors.textPrimary,
    padding: 0,
  },
  health: {
    marginBottom: 14,
  },
  offer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginTop: 12,
  },
  offerBody: {
    flex: 1,
  },
  offerTitle: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  offerText: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  offerButton: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  offerButtonText: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.accent,
  },
  healthText: {
    fontSize: type.body,
    color: colors.textSecondary,
  },
  track: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.successSoft,
    overflow: "hidden",
    marginTop: 8,
  },
  fill: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
  },
  dayBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
  },
  dayName: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  backToToday: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
  statusCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginTop: 16,
    minHeight: 80,
    justifyContent: "center",
  },
  statusRow: {
    flexDirection: "row",
  },
  stat: {
    flex: 1,
  },
  statValue: {
    fontSize: type.heading,
    fontWeight: "800",
    color: colors.textPrimary,
    fontVariant: ["tabular-nums"],
  },
  statOf: {
    fontSize: type.large,
    color: colors.textSecondary,
  },
  statLabel: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  checkInButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.success,
    borderRadius: radius.pill,
    paddingVertical: 12,
    marginTop: 16,
  },
  checkInButtonDone: {
    backgroundColor: colors.successSoft,
  },
  timerButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingVertical: 12,
    marginTop: 10,
  },
  timerText: {
    color: colors.accent,
    fontSize: type.large,
    fontWeight: "700",
  },
  undoButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 12,
  },
  undoText: {
    fontSize: type.body,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  checkInText: {
    color: colors.onSurfaceInverse,
    fontSize: type.large,
    fontWeight: "700",
  },
  checkInTextDone: {
    color: colors.success,
  },
  error: {
    color: colors.danger,
    fontSize: type.body,
  },
  sectionTitle: {
    fontSize: type.caption,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: colors.textSecondary,
    marginTop: 24,
    marginBottom: 10,
  },
  deleteButton: {
    alignSelf: "center",
    paddingHorizontal: 20,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 32,
    paddingVertical: 12,
  },
  deleteText: {
    color: colors.danger,
    fontSize: type.body,
    fontWeight: "600",
  },
});
