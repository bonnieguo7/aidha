import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AddButton from "../components/AddButton";
import CompleteCircle from "../components/CompleteCircle";
import LeftButton from "../components/LeftButton";
import EventIcon from "../components/EventIcon";
import SkyScreen from "../components/SkyScreen";
import SnoozeSheet from "../components/SnoozeSheet";
import TodayCalendarSection from "../components/TodayCalendarSection";
import HabitSummaryCard from "../components/HabitSummaryCard";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import { archivePastEvents } from "../lib/autoArchivePastEvents";
import { eventsOnDay, linkKey, withoutDuplicates } from "../lib/externalEvents";
import { buildTodayGroups, calendarRows, type HeroReason } from "../lib/todayGroups";
import { useExternalEvents } from "../lib/useExternalEvents";
import { useDepartures } from "../lib/useDepartures";
import { useSky } from "../lib/SkyContext";
import { useHabits } from "../lib/useHabits";
import { getCurrentUserLocation } from "../lib/locationPermission";
import { completeTask } from "../lib/completeTask";
import { ensureRecurringReminders } from "../lib/ensureRecurringReminders";
import { dropCoveredReminders } from "../lib/syncDueNotification";
import { itemEnd } from "../lib/duration";
import { groupFlexibleByPriority } from "../lib/priorityTiers";
import { refreshUpcomingDepartures } from "../lib/refreshUpcomingDepartures";
import { updateDepartureForTask } from "../lib/scheduleDeparture";
import { openManualForm } from "../lib/openManualForm";
import { openInMaps } from "../lib/maps";
import { snoozeTask } from "../lib/snoozeTask";
import { supabase } from "../lib/supabase";
import { configureRemovalAnimation, useCompleteAnimation } from "../lib/useCompleteAnimation";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { TasksStackParamList } from "../navigation/types";
import type { TaskRow } from "../types/task";

type Props = NativeStackScreenProps<TasksStackParamList, "TodayList">;

type SectionKind = "overdue" | "laterToday" | "priority" | "flexible";

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function formatRelative(target: Date, now: Date): string {
  const diffMin = Math.round((target.getTime() - now.getTime()) / 60000);
  if (diffMin <= 1) return "now";
  if (diffMin < 60) return `in ${diffMin} min`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 6) return `in ${diffHours} hr`;
  return `at ${formatTime(target.toISOString())}`;
}

// Color means urgency here: amber for overdue, neutral for everything else.
function sectionColor(kind: SectionKind, colors: Palette): string {
  return kind === "overdue" ? colors.warning : colors.textSecondary;
}

// When it's due comes first: the button on the right is for acting, not reading.
function rowSubtitle(kind: SectionKind, task: TaskRow): string {
  const repeats = task.recurring_frequency ? capitalize(task.recurring_frequency) : null;
  const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");
  if (kind === "overdue" && task.datetime) {
    return join(`Was due ${formatShortDate(task.datetime)}, ${formatTime(task.datetime)}`, repeats);
  }
  if (kind === "laterToday") return join(formatTime(task.datetime), task.location_raw_text, repeats);
  if (repeats) return join(repeats, task.recurring_detail);
  if (kind === "priority") return "High priority · no time set";
  // A flexible task can still carry a computed nudge date (e.g. "book a bus"
  // 2 days ahead of the trip) - say so rather than claiming there's none.
  if (kind === "flexible" && task.datetime) return `Reminder ${formatShortDate(task.datetime)}`;
  return "";
}

export default function TodayScreen({ navigation }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { recordCompletion, undoCount, refresh: refreshAccomplishments } = useAccomplishments();
  const habits = useHabits();
  const [allTasks, setAllTasks] = useState<TaskRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The task whose snooze menu is open.
  const [snoozing, setSnoozing] = useState<TaskRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const departures = useDepartures(allTasks);

  const now = useMemo(() => new Date(), [allTasks]);
  const { sky, greeting, preview } = useSky();
  // What's still ahead today in the phone's calendars.
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const calendar = useExternalEvents(dayStart, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const calendarToday = useMemo(
    () => withoutDuplicates(eventsOnDay(calendar.events, now), allTasks).filter((e) => new Date(e.end) > now),
    [calendar.events, allTasks, now]
  );
  const groups = useMemo(
    () => buildTodayGroups(allTasks, now, calendarRows(calendarToday)),
    [allTasks, now, calendarToday]
  );
  // The event shown as "Next up" isn't listed again below it.
  const calendarListed = calendarToday.filter((e) => `calendar:${linkKey(e)}` !== groups.hero?.id);
  const flexibleTiers = useMemo(() => groupFlexibleByPriority(groups.flexibleList), [groups.flexibleList]);

  async function loadTasks(): Promise<TaskRow[]> {
    setError(null);
    const { data, error: fetchError } = await supabase
      .from("tasks")
      .select("*")
      .eq("is_completed", false)
      .order("datetime", { ascending: true, nullsFirst: false });

    if (fetchError) {
      setError(fetchError.message);
      return [];
    }

    const active = await dropCoveredReminders(
      await ensureRecurringReminders(await archivePastEvents((data ?? []) as TaskRow[]))
    );
    const refreshed = await refreshUpcomingDepartures(active);
    setAllTasks(refreshed);
    return refreshed;
  }

  useFocusEffect(
    useCallback(() => {
      setIsLoading(true);
      loadTasks().finally(() => setIsLoading(false));
      refreshAccomplishments();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  // An Undo brought a task back.
  useEffect(() => {
    if (undoCount > 0) loadTasks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoCount]);

  // Pull-to-refresh is an explicit "where am I right now" signal from the
  // user, unlike the automatic recheck inside refreshUpcomingDepartures
  // (which only recomputes a departure once the event is within
  // DEPARTURE_RECHECK_WINDOW_MINUTES). So a manual refresh always re-anchors
  // the "Next up" hero's departure to the user's current location, no matter
  // how far out the event still is - other tasks are left to the automatic
  // window-based recheck.
  async function refreshHeroDeparture(rows: TaskRow[]) {
    const hero = buildTodayGroups(rows, new Date()).hero;
    if (!hero || !hero.location_raw_text || !hero.datetime || departures.leftFor(hero)) return;

    const userLocation = await getCurrentUserLocation();
    if (!userLocation) return;

    const updated = await updateDepartureForTask(hero, userLocation);
    setAllTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    habits.reload();
    calendar.refresh();
    const rows = await loadTasks();
    await refreshHeroDeparture(rows);
    setIsRefreshing(false);
  }

  // Resolves to false if it couldn't be saved.
  async function handleComplete(item: TaskRow): Promise<boolean> {
    setBusyId(item.id);
    const { next, error: completeError, completed } = await completeTask(item);
    setBusyId(null);

    if (completeError) {
      Alert.alert("Couldn't mark it done", completeError);
      return false;
    }
    if (completed) recordCompletion(item, next);
    configureRemovalAnimation();
    setAllTasks((prev) => [...prev.filter((t) => t.id !== item.id), ...(next ? [next] : [])]);
    return true;
  }

  // Resolves to an error message for the snooze sheet to show, or null.
  async function applySnooze(item: TaskRow, until: Date): Promise<string | null> {
    const { error: snoozeError } = await snoozeTask(item, until);
    if (!snoozeError) await loadTasks();
    return snoozeError;
  }

  // Profile is its own tab, outside this stack, which this screen's types don't
  // cover.
  function openProfile() {
    (navigation.getParent() as any)?.navigate("Profile");
  }

  // Its own tab too: checking in and each habit's details are there.
  function openHabits() {
    (navigation.getParent() as any)?.navigate("Habits", { screen: "HabitsHome" });
  }

  function openTask(item: TaskRow) {
    navigation.navigate("EditTask", { task: item });
  }

  function goToCalendar() {
    navigation.navigate("DaySchedule", { date: new Date().toISOString() });
  }

  function goToNewTask() {
    (navigation.getParent() as any)?.navigate("New Task");
  }

  function addByHand() {
    openManualForm(navigation, "Today");
  }

  const isBrandNew = allTasks.length === 0 && habits.statuses.length === 0;

  const hasAnything =
    Boolean(groups.hero) ||
    groups.overdueList.length > 0 ||
    groups.laterTodayList.length > 0 ||
    groups.noDateHighPriorityList.length > 0 ||
    groups.flexibleList.length > 0;

  const habitsSection = <HabitSummaryCard statuses={habits.statuses} onPress={openHabits} labelColor={sky.ink} />;

  return (
    <SkyScreen>
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.topBar}>
        <Pressable
          style={styles.identity}
          onPress={openProfile}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Open profile"
        >
          <View style={styles.avatar}>
            <Ionicons name="sparkles-outline" size={18} color={colors.accent} />
          </View>
          <View>
            <Text style={[styles.appName, { color: sky.ink }]}>Aidha</Text>
          </View>
        </Pressable>
        <View style={styles.topBarActions}>
          <Pressable
            onPress={() => navigation.navigate("Passport")}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Puzzle and passport"
          >
            <Ionicons name="extension-puzzle-outline" size={22} color={sky.ink} />
          </Pressable>
          <Pressable
            onPress={goToCalendar}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Day view, today"
          >
            <Ionicons name="calendar-outline" size={22} color={sky.ink} />
          </Pressable>
          <Pressable onPress={openProfile} hitSlop={10} accessibilityRole="button" accessibilityLabel="Profile and settings">
            <Ionicons name="settings-outline" size={22} color={sky.ink} />
          </Pressable>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={sky.ink} />
          }
        >
          <Text style={[styles.dateLabel, { color: sky.muted }]}>
            {now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }).toUpperCase()}
          </Text>
          <View style={styles.titleRow}>
            {/* While developing, hold the greeting to step through the skies. */}
            <Text style={[styles.title, { color: sky.ink }]} onLongPress={__DEV__ ? preview : undefined}>
              {greeting}
            </Text>
            <AddButton onPress={addByHand} />
          </View>

          {error && <Text style={styles.error}>{error}</Text>}

          {!hasAnything ? (
            <>
              {calendarToday.length === 0 && (
                <View style={styles.emptyState}>
                  <Ionicons name="sparkles-outline" size={22} color={sky.muted} />
                  <Text style={[styles.emptyText, { color: sky.ink }]}>
                    {isBrandNew
                      ? "Tell Aidha what's on your mind, and it'll keep track of when to do it and when to leave."
                      : "Nothing on deck today. Nice."}
                  </Text>
                  <Pressable
                    // A first task starts in the chat, which is what sets Aidha apart.
                    onPress={isBrandNew ? goToNewTask : addByHand}
                    style={({ pressed }) => [styles.emptyButton, pressed && styles.pressed]}
                    accessibilityRole="button"
                  >
                    <Ionicons name="add" size={18} color={colors.onSurfaceInverse} />
                    <Text style={styles.emptyButtonText}>{isBrandNew ? "Add your first task" : "Add a task"}</Text>
                  </Pressable>
                </View>
              )}
              <TodayCalendarSection events={calendarListed} day={now} labelColor={sky.ink} />
              {habitsSection}
            </>
          ) : (
            <>
              {groups.hero && (
                <HeroCard
                  // Keyed by task so the next hero mounts fresh - otherwise it
                  // inherits the previous card's finished fade-out (opacity 0)
                  // and renders as an invisible block of empty space.
                  key={groups.hero.id}
                  task={groups.hero}
                  reason={groups.heroReason}
                  now={now}
                  busy={busyId === groups.hero.id}
                  leftAt={departures.leftFor(groups.hero)?.left_at ?? null}
                  isLeaving={departures.leavingId === groups.hero.id}
                  onLeave={
                    departures.isAvailable && !groups.hero.calendar_draft ? () => departures.leave(groups.hero!) : null
                  }
                  onOpen={() => openTask(groups.hero!)}
                  onComplete={() => handleComplete(groups.hero!)}
                  onSnooze={() => setSnoozing(groups.hero!)}
                />
              )}

              {groups.overdueList.length > 0 && (
                <Section labelColor={sky.ink} kind="overdue" label="Overdue">
                  {groups.overdueList.map((item, index) => (
                    <TaskRowItem
                      key={item.id}
                      kind="overdue"
                      task={item}
                      busy={busyId === item.id}
                      isLast={index === groups.overdueList.length - 1}
                      onOpen={() => openTask(item)}
                      onComplete={() => handleComplete(item)}
                      onSnooze={() => setSnoozing(item)}
                    />
                  ))}
                </Section>
              )}

              {groups.laterTodayList.length > 0 && (
                <Section labelColor={sky.ink} kind="laterToday" label="Later today">
                  {groups.laterTodayList.map((item, index) => (
                    <TaskRowItem
                      key={item.id}
                      kind="laterToday"
                      task={item}
                      leaveButton={
                        departures.isAvailable && !departures.leftFor(item) ? (
                          <LeftButton
                            task={item}
                            compact
                            busy={departures.leavingId === item.id}
                            onPress={() => departures.leave(item)}
                          />
                        ) : null
                      }
                      busy={busyId === item.id}
                      isLast={index === groups.laterTodayList.length - 1}
                      onOpen={() => openTask(item)}
                      onComplete={() => handleComplete(item)}
                      onSnooze={() => setSnoozing(item)}
                    />
                  ))}
                </Section>
              )}

              {groups.noDateHighPriorityList.length > 0 && (
                <Section labelColor={sky.ink} kind="priority" label="High priority">
                  {groups.noDateHighPriorityList.map((item, index) => (
                    <TaskRowItem
                      key={item.id}
                      kind="priority"
                      task={item}
                      busy={busyId === item.id}
                      isLast={index === groups.noDateHighPriorityList.length - 1}
                      onOpen={() => openTask(item)}
                      onComplete={() => handleComplete(item)}
                      onSnooze={() => setSnoozing(item)}
                    />
                  ))}
                </Section>
              )}

              <TodayCalendarSection events={calendarListed} day={now} labelColor={sky.ink} />

              {habitsSection}

              {groups.flexibleList.length > 0 && (
                <View style={styles.section}>
                  <View style={styles.sectionHeaderRow}>
                    <View style={[styles.sectionDot, { backgroundColor: sectionColor("flexible", colors) }]} />
                    <Text style={[styles.sectionLabel, { color: sky.ink }]}>
                      When you have time
                    </Text>
                  </View>
                  <View style={styles.groupCard}>
                    {flexibleTiers.map((tier, tierIndex) => (
                      <View key={tier.key}>
                        <View
                          style={[
                            styles.priorityTierHeader,
                            tierIndex > 0 && styles.priorityTierHeaderDivider,
                          ]}
                        >
                          <Text style={[styles.priorityTierHeaderText, tier.priority === "high" && styles.priorityTierHeaderHigh]}>
                            {tier.label}
                          </Text>
                        </View>
                        {tier.items.map((item, index) => (
                          <TaskRowItem
                            key={item.id}
                            kind="flexible"
                            task={item}
                            busy={busyId === item.id}
                            isLast={index === tier.items.length - 1}
                            onOpen={() => openTask(item)}
                            onComplete={() => handleComplete(item)}
                            onSnooze={() => setSnoozing(item)}
                          />
                        ))}
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}

      {snoozing && (
        <SnoozeSheet
          key={snoozing.id}
          task={snoozing}
          onSnooze={(until) => applySnooze(snoozing, until)}
          onClose={() => setSnoozing(null)}
        />
      )}
    </SafeAreaView>
    </SkyScreen>
  );
}

function HeroCard({
  task,
  reason,
  now,
  busy,
  leftAt,
  isLeaving,
  onLeave,
  onOpen,
  onComplete,
  onSnooze,
}: {
  task: TaskRow;
  reason: HeroReason;
  now: Date;
  busy: boolean;
  // When the user tapped "I left!" for this, if they have.
  leftAt: string | null;
  isLeaving: boolean;
  // Null when "I left!" can't be offered.
  onLeave: (() => void) | null;
  onOpen: () => void;
  onComplete: () => Promise<boolean>;
  onSnooze: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const pill =
    reason === "leaving" && leftAt
      ? { icon: "walk-outline" as const, text: "On your way", suffix: ` · left ${formatTime(leftAt)}` }
      : reason === "leaving"
      ? {
          icon: "time-outline" as const,
          text: `Leave ${formatRelative(new Date(task.leaving_by!), now)}`,
          suffix: ` · ${formatTime(task.leaving_by)}`,
        }
      : reason === "now"
        ? {
            icon: "play-circle-outline" as const,
            text: "Happening now",
            suffix: ` · until ${formatTime(itemEnd(task)!.toISOString())}`,
          }
      : reason === "upcoming"
        ? { icon: "time-outline" as const, text: formatRelative(new Date(task.datetime!), now), suffix: "" }
        : reason === "overdue"
          ? { icon: "alert-circle-outline" as const, text: `Was due ${formatShortDate(task.datetime!)}`, suffix: "" }
          : { icon: "flag-outline" as const, text: "High priority", suffix: " · no time set" };

  const { animatedStyle, playComplete, isCompleting } = useCompleteAnimation();

  const pillContent = (
    <>
      <View style={styles.heroPillRow}>
        <Ionicons name={pill.icon} size={14} color={colors.accent} />
        <Text style={styles.heroPillText}>
          {pill.text}
          <Text style={styles.heroPillSuffix}>{pill.suffix}</Text>
        </Text>
      </View>
      {reason === "leaving" && task.departure_origin_label && (
        <Text style={styles.heroPillOrigin}>From {task.departure_origin_label}</Text>
      )}
      {reason === "leaving" && task.travel_directions_summary && (
        <Text style={styles.heroPillOrigin}>{task.travel_directions_summary}</Text>
      )}
    </>
  );

  return (
    <Animated.View style={[styles.heroCard, animatedStyle]}>
      <View style={styles.heroBar}>
        <View style={styles.heroBarLeft}>
          <Ionicons name="sparkles-outline" size={13} color={colors.onSurfaceInverse} />
          <Text style={styles.heroBarText}>NEXT UP</Text>
        </View>
      </View>

      <Pressable onPress={onOpen} style={styles.heroBody} accessibilityRole="button">
        <Text style={styles.heroTitle}>{task.title}</Text>

        {task.location_raw_text && (
          <View style={styles.heroRow}>
            <Ionicons name="location-outline" size={14} color={colors.accent} />
            <Text style={styles.heroRowText}>{task.location_raw_text}</Text>
          </View>
        )}
        {task.datetime && (
          <View style={styles.heroRow}>
            <Ionicons name="calendar-outline" size={14} color={colors.accent} />
            <Text style={styles.heroRowText}>{formatShortDate(task.datetime)}</Text>
          </View>
        )}
        {task.datetime && (
          <View style={styles.heroRow}>
            <Ionicons name="time-outline" size={14} color={colors.accent} />
            <Text style={styles.heroRowText}>
              {formatTime(task.datetime)}
              {task.duration_minutes ? ` - ${formatTime(itemEnd(task)!.toISOString())}` : ""}
            </Text>
          </View>
        )}

        {task.location_raw_text ? (
          <Pressable
            onPress={() => openInMaps(task.resolved_address ?? task.location_raw_text!)}
            style={({ pressed }) => [styles.heroPill, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityHint="Opens the place in Maps"
          >
            {pillContent}
            <View style={styles.heroMaps}>
              <Ionicons name="navigate-outline" size={14} color={colors.accent} />
              <Text style={styles.heroMapsText}>Open in Maps</Text>
            </View>
          </Pressable>
        ) : (
          <View style={styles.heroPill}>{pillContent}</View>
        )}

        {onLeave && !leftAt && <LeftButton task={task} busy={isLeaving} onPress={onLeave} />}

        {/* Only tasks: an event is a fixed appointment, and archives itself once
            its time passes (see loadTasks). */}
        {task.type === "task" && (
          <View style={styles.heroActions}>
            <Pressable
              onPress={() => playComplete(onComplete)}
              disabled={busy || isCompleting}
              style={({ pressed }) => [styles.heroButton, styles.heroButtonPrimary, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Mark ${task.title} done`}
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.onSurfaceInverse} />
              ) : (
                <>
                  <Ionicons name="checkmark" size={16} color={colors.onSurfaceInverse} />
                  <Text style={[styles.heroButtonText, styles.heroButtonTextPrimary]}>Done</Text>
                </>
              )}
            </Pressable>
            <Pressable
              onPress={onSnooze}
              disabled={busy || isCompleting}
              style={({ pressed }) => [styles.heroButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Snooze ${task.title}`}
            >
              <Ionicons name="alarm-outline" size={16} color={colors.accent} />
              <Text style={styles.heroButtonText}>Snooze</Text>
            </Pressable>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

// The dot keeps the section's colour; the label takes the sky's, to stay readable.
function Section({
  kind,
  label,
  labelColor,
  children,
}: {
  kind: SectionKind;
  label: string;
  labelColor: string;
  children: React.ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeaderRow}>
        <View style={[styles.sectionDot, { backgroundColor: sectionColor(kind, colors) }]} />
        <Text style={[styles.sectionLabel, { color: labelColor }]}>{label}</Text>
      </View>
      <View style={styles.groupCard}>{children}</View>
    </View>
  );
}

function TaskRowItem({
  kind,
  task,
  leaveButton = null,
  busy,
  isLast,
  onOpen,
  onComplete,
  onSnooze,
}: {
  kind: SectionKind;
  task: TaskRow;
  leaveButton?: React.ReactNode;
  busy: boolean;
  isLast: boolean;
  onOpen: () => void;
  onComplete: () => Promise<boolean>;
  onSnooze: () => void;
}) {
  const styles = useStyles(makeStyles);
  const subtitle = rowSubtitle(kind, task);
  const { animatedStyle, playComplete, isCompleting } = useCompleteAnimation();

  return (
    <Animated.View style={[styles.row, !isLast && styles.rowDivider, animatedStyle]}>
      {/* Events archive themselves once their time passes (see loadTasks), so
          they get a plain icon instead of something to tick. */}
      {task.type === "task" ? (
        <CompleteCircle
          title={task.title}
          done={isCompleting}
          busy={busy}
          onPress={() => playComplete(onComplete)}
        />
      ) : (
        <EventIcon title={task.title} />
      )}
      <Pressable style={styles.rowMain} onPress={onOpen} accessibilityRole="button">
        <Text style={styles.rowTitle} numberOfLines={2}>
          {task.title}
        </Text>
        {subtitle.length > 0 && (
          <Text style={styles.rowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        )}
      </Pressable>
      {leaveButton}
      {task.type === "task" && (kind === "overdue" || kind === "laterToday") && (
        <Pressable
          onPress={onSnooze}
          disabled={busy || isCompleting}
          hitSlop={8}
          style={({ pressed }) => [styles.rowPill, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Snooze ${task.title}`}
        >
          <Text style={styles.rowPillText}>Snooze</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  // Clear, so the sky shows through.
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  topBarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  appName: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  dateLabel: {
    fontSize: type.caption,
    fontWeight: "600",
    color: colors.textSecondary,
    letterSpacing: 0.5,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 2,
    marginBottom: 16,
  },
  title: {
    fontSize: type.heading,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  error: {
    color: colors.danger,
    backgroundColor: colors.surface,
    borderRadius: radius.small,
    overflow: "hidden",
    padding: 10,
    marginBottom: 12,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    gap: 8,
  },
  emptyButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 20,
    marginTop: 8,
  },
  emptyButtonText: {
    color: colors.onSurfaceInverse,
    fontSize: type.body,
    fontWeight: "600",
  },
  emptyText: {
    textAlign: "center",
    maxWidth: 280,
    color: colors.textSecondary,
    fontSize: type.body,
  },
  heroCard: {
    borderRadius: radius.large,
    overflow: "hidden",
    marginBottom: 22,
  },
  heroBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.accentDark,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  heroBarLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  heroBarText: {
    color: colors.onSurfaceInverse,
    fontSize: type.caption,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  heroBody: {
    backgroundColor: colors.accentSoft,
    padding: 16,
  },
  heroTitle: {
    fontSize: type.title,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: 8,
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  heroRowText: {
    fontSize: type.body,
    color: colors.textPrimary,
    fontWeight: "500",
  },
  heroPill: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 14,
  },
  heroPillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  heroPillText: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.accent,
  },
  heroPillSuffix: {
    fontWeight: "400",
    color: colors.textSecondary,
  },
  heroPillOrigin: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 4,
    marginLeft: 22,
  },
  heroMaps: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
  },
  heroMapsText: {
    fontSize: type.caption,
    fontWeight: "600",
    color: colors.accent,
  },
  heroActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  heroButton: {
    flex: 1,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
  },
  heroButtonPrimary: {
    backgroundColor: colors.accent,
  },
  heroButtonText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
  heroButtonTextPrimary: {
    color: colors.onSurfaceInverse,
  },
  pressed: {
    opacity: 0.6,
  },
  section: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  sectionDot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
  },
  sectionLabel: {
    fontSize: type.caption,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  groupCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  priorityTierHeader: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 4,
  },
  priorityTierHeaderDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  priorityTierHeaderText: {
    color: colors.textSecondary,
    fontSize: type.caption,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  priorityTierHeaderHigh: {
    color: colors.accent,
  },
  rowMain: {
    flex: 1,
  },
  rowTitle: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  rowSubtitle: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 1,
  },
  rowPill: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  rowPillText: {
    color: colors.accent,
    fontSize: type.caption,
    fontWeight: "700",
  },
});
