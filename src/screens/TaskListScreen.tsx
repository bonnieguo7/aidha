import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useScrollToTop } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  LayoutAnimation,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import AddButton from "../components/AddButton";
import { ExternalAgendaRow, TaskAgendaRow } from "../components/AgendaRow";
import CalendarStrip from "../components/CalendarStrip";
import { SegmentedControl } from "../components/FieldEditorUI";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import {
  agendaDay,
  agendaWeek,
  anytimeTasks,
  markedDays,
  weekTitle,
  withLatest,
  type AgendaDay,
} from "../lib/agenda";
import { archivePastEvents } from "../lib/autoArchivePastEvents";
import { visibleRange, weekDays, type CalendarMode } from "../lib/calendarGrid";
import { completeTask } from "../lib/completeTask";
import { deleteTask } from "../lib/deleteTask";
import { isInProgress, isPastEvent } from "../lib/duration";
import { ensureRecurringReminders } from "../lib/ensureRecurringReminders";
import { coveredDays, isEventOver, withoutDuplicates } from "../lib/externalEvents";
import { dayKey } from "../lib/habits";
import { openManualForm } from "../lib/openManualForm";
import { refreshUpcomingDepartures } from "../lib/refreshUpcomingDepartures";
import { restoreTask } from "../lib/restoreTask";
import { supabase } from "../lib/supabase";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import { useCalendarMode } from "../lib/useCalendarMode";
import { configureRemovalAnimation } from "../lib/useCompleteAnimation";
import { useExternalEvents } from "../lib/useExternalEvents";
import type { TasksStackParamList } from "../navigation/types";
import type { TaskRow } from "../types/task";
import SkyScreen from "../components/SkyScreen";
import { useSky } from "../lib/SkyContext";
import { skyChip } from "../lib/sky";

type Props = NativeStackScreenProps<TasksStackParamList, "TaskList">;

// "Anytime" holds what isn't tied to a day, which has no place in the other two.
type ScheduleView = "day" | "week" | "anytime";

const formatTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Past its time and still not done. An event is just over.
const isLate = (task: TaskRow, now: Date) =>
  task.type === "task" && !task.is_completed && new Date(task.datetime!) < now && !isInProgress(task, now);

function anytimeDetail(task: TaskRow): string | null {
  const parts = [task.recurring_frequency && capitalize(task.recurring_frequency)];
  if (task.type === "event") parts.push("No date yet");
  else if (task.priority === "high") parts.push("High priority");
  // A flexible task's date is a reminder, not a deadline.
  if (task.datetime) parts.push(`Reminder ${formatDate(task.datetime)}`);
  return parts.filter(Boolean).join(" · ") || null;
}

// The tasks and events of one day or one week, picked in the calendar on top.
export default function TaskListScreen({ navigation }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { recordCompletion, recordUncompletion, undoCount } = useAccomplishments();
  const [mode, setMode] = useCalendarMode();
  const [view, setView] = useState<ScheduleView>("day");
  const [pickedDay, setPickedDay] = useState(() => new Date());
  const [open, setOpen] = useState<TaskRow[]>([]);
  // Everything dated in the calendar's weeks, done or not.
  const [dated, setDated] = useState<TaskRow[]>([]);
  // The range `dated` was loaded for, so a new one isn't taken for empty.
  const [datedFrom, setDatedFrom] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const now = new Date();
  const range = visibleRange(pickedDay);
  const calendar = useExternalEvents(range.from, range.to);
  const rows = useMemo(() => withLatest(dated, open), [dated, open]);
  const external = useMemo(() => withoutDuplicates(calendar.events, rows), [calendar.events, rows]);
  const marked = useMemo(() => new Set([...markedDays(rows), ...coveredDays(external)]), [rows, external]);
  const anytime = anytimeTasks(open);
  const isEmpty = open.length === 0 && external.length === 0;

  // --- Loading ---

  async function loadOpen() {
    const { data, error: fetchError } = await supabase
      .from("tasks")
      .select("*")
      .eq("is_completed", false)
      .order("created_at", { ascending: false });
    if (fetchError) {
      setError(fetchError.message);
      return;
    }
    setError(null);
    const active = await ensureRecurringReminders(await archivePastEvents((data ?? []) as TaskRow[]));
    setOpen(await refreshUpcomingDepartures(active));
  }

  // Swiping quickly overlaps requests; only the latest one's result may land.
  const datedRequest = useRef(0);
  const fromIso = range.from.toISOString();
  const toIso = range.to.toISOString();
  const loadDated = useCallback(async () => {
    const id = ++datedRequest.current;
    const { data, error: fetchError } = await supabase
      .from("tasks")
      .select("*")
      .gte("datetime", fromIso)
      .lt("datetime", toIso);
    if (id !== datedRequest.current) return;
    if (fetchError) setError(fetchError.message);
    else setDated((data ?? []) as TaskRow[]);
    setDatedFrom(fromIso);
  }, [fromIso, toIso]);

  // Quiet after the first time, so coming back doesn't flash a spinner.
  useFocusEffect(
    useCallback(() => {
      loadOpen().finally(() => setIsLoading(false));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );
  useFocusEffect(
    useCallback(() => {
      loadDated();
    }, [loadDated])
  );

  // An Undo brought a task back.
  useEffect(() => {
    if (undoCount > 0) {
      loadOpen();
      loadDated();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoCount]);

  async function handleRefresh() {
    setIsRefreshing(true);
    calendar.refresh();
    await Promise.all([loadOpen(), loadDated()]);
    setIsRefreshing(false);
  }

  const scrollRef = useRef<ScrollView>(null);
  const { sky } = useSky();
  useScrollToTop(scrollRef);

  function showDay(day: Date) {
    setPickedDay(day);
    setView("day");
  }

  // In the week, a picked day is brought into view: at once if it's on screen,
  // otherwise when its week is laid out.
  const weekOffsets = useRef(new Map<string, number>());
  const jumpTo = useRef<Date | null>(null);

  function jumpToDay(shown: AgendaDay[]) {
    const target = jumpTo.current;
    if (!target || shown.length === 0) return;
    // The week being left can still report its layout on the way out.
    if (dayKey(weekDays(target)[0]) !== dayKey(weekDays(shown[0].day)[0])) return;
    // A day with nothing on it isn't listed, so the next one that is.
    const { key } = shown.find((d) => d.key >= dayKey(target)) ?? shown[shown.length - 1];
    const y = weekOffsets.current.get(key);
    if (y === undefined) return;
    jumpTo.current = null;
    const top = key === shown[0].key ? 0 : y;
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: top, animated: true }));
  }

  function pickDay(day: Date) {
    setPickedDay(day);
    if (view !== "week") return;
    jumpTo.current = day;
    if (dayKey(weekDays(day)[0]) === dayKey(weekDays(pickedDay)[0])) jumpToDay(agendaWeek(rows, external, day, now));
    else weekOffsets.current.clear();
  }

  function changeMode(next: CalendarMode) {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setMode(next);
  }

  // --- Acting on a row ---

  const openArchive = useCallback(() => navigation.navigate("Archive"), [navigation]);
  // Starts on the day being looked at. Today is what's shown to begin with, so
  // it doesn't count as choosing one.
  const pickedKey = dayKey(pickedDay);
  const hasChosenDay = view !== "anytime" && pickedKey !== dayKey(now);
  const addByHand = useCallback(
    () => openManualForm(navigation, "Tasks", hasChosenDay ? pickedDay : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, hasChosenDay, pickedKey]
  );
  useLayoutEffect(() => {
    // A bare icon, like the ones at the top of Today.
    const archive = (
      <Pressable
        onPress={openArchive}
        style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Archive"
      >
        <Ionicons name="archive-outline" size={22} color={sky.ink} />
      </Pressable>
    );
    const actions = (
      <View style={styles.headerActions}>
        <AddButton onPress={addByHand} />
        {archive}
      </View>
    );
    navigation.setOptions({
      headerRight: () => actions,
      // iOS 26 otherwise draws a glass circle behind header buttons.
      unstable_headerRightItems: () => [{ type: "custom", element: actions, hidesSharedBackground: true }],
    });
  }, [navigation, openArchive, addByHand, sky.ink]);

  // Resolves to false if it couldn't be saved.
  async function handleToggle(task: TaskRow): Promise<boolean> {
    // Done already, on a day gone by: put it back.
    if (task.is_completed) {
      const restoreError = await restoreTask(task);
      if (restoreError) {
        Alert.alert("Couldn't restore it", restoreError);
        return false;
      }
      recordUncompletion(task);
      await Promise.all([loadOpen(), loadDated()]);
      // Its row stays, now unticked, so it must come back into view.
      return false;
    }
    const { next, error: completeError, completed } = await completeTask(task);
    if (completeError) {
      Alert.alert("Couldn't mark it done", completeError);
      return false;
    }
    if (completed) recordCompletion(task, next);
    const isLeaving = view === "anytime";
    if (isLeaving) configureRemovalAnimation();
    setOpen((prev) => [...prev.filter((t) => t.id !== task.id), ...(next ? [next] : [])]);
    await loadDated();
    // On its day it stays, now ticked, so its row must come back into view.
    return isLeaving;
  }

  async function handleDelete(task: TaskRow) {
    const { deleted, error: deleteError } = await deleteTask(task);
    if (deleteError) Alert.alert("Couldn't delete it", deleteError);
    if (!deleted) return;
    configureRemovalAnimation();
    setOpen((prev) => prev.filter((t) => t.id !== task.id));
    setDated((prev) => prev.filter((t) => t.id !== task.id));
  }

  function taskRow(task: TaskRow, isFirst: boolean, compact = false) {
    const isAnytime = view === "anytime";
    return (
      <TaskAgendaRow
        key={task.id}
        task={task}
        meta={isAnytime ? null : isInProgress(task, now) && !task.is_completed ? "Now" : formatTime(task.datetime!)}
        detail={isAnytime ? anytimeDetail(task) : task.recurring_frequency && capitalize(task.recurring_frequency)}
        isUrgent={!isAnytime && isLate(task, now)}
        isOver={!isAnytime && isPastEvent(task, now)}
        compact={compact}
        isFirst={isFirst}
        onOpen={() => navigation.navigate("EditTask", { task })}
        onToggle={() => handleToggle(task)}
        onDelete={() => handleDelete(task)}
      />
    );
  }

  function dayCard({ day, items }: AgendaDay, compact = false) {
    return (
      <View style={styles.card}>
        {items.map((item, i) =>
          item.kind === "external" ? (
            <ExternalAgendaRow
              key={item.event.id}
              event={item.event}
              day={day}
              isFirst={i === 0}
              isOver={isEventOver(item.event, day, now)}
              compact={compact}
            />
          ) : (
            taskRow(item.task, i === 0, compact)
          )
        )}
      </View>
    );
  }

  function renderDay() {
    const shown = agendaDay(rows, external, pickedDay, now);
    return (
      <>
        <View style={styles.heading}>
          <Text style={[styles.headingText, { color: sky.ink }]} accessibilityRole="header">
            {shown.title}
          </Text>
          <Pressable
            onPress={() => navigation.navigate("DaySchedule", { date: shown.day.toISOString() })}
            hitSlop={10}
            style={({ pressed }) => [styles.byHour, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${shown.title} by hour`}
          >
            <Ionicons name="time-outline" size={15} color={colors.accentDark} />
            <Text style={styles.byHourText}>By hour</Text>
          </Pressable>
        </View>
        {shown.items.length > 0 ? dayCard(shown) : <Text style={[styles.nothing, { color: sky.muted }]}>Nothing on this day.</Text>}
      </>
    );
  }

  function renderWeek() {
    const days = agendaWeek(rows, external, pickedDay, now);
    const { name, range: dates } = weekTitle(pickedDay, now);
    return (
      <>
        <View style={styles.heading}>
          <Text style={[styles.headingText, { color: sky.ink }]} accessibilityRole="header">
            {name ?? dates}
            {name && <Text style={[styles.headingDates, { color: sky.muted }]}>{`  ${dates}`}</Text>}
          </Text>
        </View>
        {days.length === 0 && <Text style={[styles.nothing, { color: sky.muted }]}>Nothing this week.</Text>}
        {days.map((d) => (
          <View
            key={d.key}
            style={styles.weekDay}
            onLayout={(e) => {
              weekOffsets.current.set(d.key, e.nativeEvent.layout.y);
              jumpToDay(days);
            }}
          >
            <Pressable
              onPress={() => showDay(d.day)}
              hitSlop={{ top: 6, bottom: 6 }}
              style={({ pressed }) => [styles.weekDayHeader, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityHint="Shows only this day"
            >
              <Text style={[styles.weekDayTitle, { color: sky.ink }]}>{d.title}</Text>
              <Ionicons name="chevron-forward" size={14} color={sky.muted} />
            </Pressable>
            {dayCard(d, true)}
          </View>
        ))}
      </>
    );
  }

  function renderAnytime() {
    if (anytime.length === 0) return <Text style={[styles.nothing, { color: sky.muted }]}>Things without a date show up here.</Text>;
    return <View style={styles.card}>{anytime.map((task, i) => taskRow(task, i === 0))}</View>;
  }

  const isWaiting = isLoading || (view !== "anytime" && datedFrom !== fromIso);

  return (
    <SkyScreen>
      <View style={styles.views}>
        <SegmentedControl
          options={[
            { label: "Day", value: "day" as ScheduleView },
            { label: "Week", value: "week" as ScheduleView },
            { label: anytime.length > 0 ? `Anytime (${anytime.length})` : "Anytime", value: "anytime" as ScheduleView },
          ]}
          value={view}
          onChange={setView}
        />
      </View>
      {view !== "anytime" && (
        <CalendarStrip
          mode={mode}
          onModeChange={changeMode}
          selectedDay={pickedDay}
          onSelectDay={pickDay}
          onStep={setPickedDay}
          onToday={() => setPickedDay(new Date())}
          selectsWeek={view === "week"}
          marked={marked}
        />
      )}
      {isWaiting ? (
        <View style={styles.centered}>
          <ActivityIndicator color={sky.ink} />
        </View>
      ) : (
        <ScrollView
          // A different day or week starts from its top.
          key={`${view}${view === "week" ? dayKey(weekDays(pickedDay)[0]) : pickedKey}`}
          ref={scrollRef}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={sky.ink} />}
        >
          {error && <Text style={styles.error}>{error}</Text>}
          {view === "day" ? renderDay() : view === "week" ? renderWeek() : renderAnytime()}
          {isEmpty && !error && (
            <Pressable
              onPress={addByHand}
              style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={18} color={colors.onSurfaceInverse} />
              <Text style={styles.addButtonText}>Add a task or event</Text>
            </Pressable>
          )}
        </ScrollView>
      )}
    </SkyScreen>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  headerAction: {
    padding: 4,
  },
  pressed: {
    opacity: 0.5,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
  },
  error: {
    ...skyChip(colors),
    color: colors.danger,
    marginBottom: 12,
  },
  views: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    minHeight: 30,
    marginBottom: 10,
  },
  headingText: {
    flexShrink: 1,
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  headingDates: {
    fontSize: type.body,
    fontWeight: "400",
    color: colors.textSecondary,
  },
  byHour: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  byHourText: {
    fontSize: type.caption,
    fontWeight: "700",
    color: colors.accentDark,
  },
  weekDay: {
    marginBottom: 14,
  },
  weekDayHeader: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    minHeight: 28,
  },
  weekDayTitle: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    overflow: "hidden",
  },
  nothing: {
    fontSize: type.body,
    color: colors.textSecondary,
  },
  addButton: {
    alignSelf: "center",
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 20,
    marginTop: 16,
  },
  addButtonText: {
    color: colors.onSurfaceInverse,
    fontSize: type.body,
    fontWeight: "600",
  },
});
