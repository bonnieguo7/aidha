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
import { ExternalAgendaRow, TaskAgendaRow } from "../components/AgendaRow";
import CalendarStrip from "../components/CalendarStrip";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import { buildAgenda, markedDays, type AgendaSection } from "../lib/agenda";
import { archivePastEvents } from "../lib/autoArchivePastEvents";
import { visibleRange, type CalendarMode } from "../lib/calendarGrid";
import { completeTask } from "../lib/completeTask";
import { deleteTask } from "../lib/deleteTask";
import { isInProgress } from "../lib/duration";
import { ensureRecurringReminders } from "../lib/ensureRecurringReminders";
import { coveredDays, withoutDuplicates } from "../lib/externalEvents";
import { dayKey } from "../lib/habits";
import { refreshUpcomingDepartures } from "../lib/refreshUpcomingDepartures";
import { restoreTask } from "../lib/restoreTask";
import { supabase } from "../lib/supabase";
import { colors, radius, type } from "../lib/theme";
import { useCalendarMode } from "../lib/useCalendarMode";
import { configureRemovalAnimation } from "../lib/useCompleteAnimation";
import { useExternalEvents } from "../lib/useExternalEvents";
import type { TasksStackParamList } from "../navigation/types";
import type { TaskRow } from "../types/task";

type Props = NativeStackScreenProps<TasksStackParamList, "TaskList">;

// How far ahead the list shows the phone's calendar events.
const UPCOMING_DAYS = 14;

const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
const formatTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// The heading already gives the day, so a row only adds what that leaves out.
function rowMeta(section: AgendaSection, task: TaskRow, now: Date): string | null {
  if (!task.datetime) return null;
  if (section.kind === "overdue") return formatDate(task.datetime);
  // A flexible task's date is a reminder, not a deadline.
  if (section.kind === "anytime") return null;
  if (section.kind === "day" && isInProgress(task, now)) return "Now";
  return formatTime(task.datetime);
}

function rowDetail(section: AgendaSection, task: TaskRow): string | null {
  const parts = [task.recurring_frequency && capitalize(task.recurring_frequency)];
  if (section.kind === "anytime") {
    if (task.type === "event") parts.push("No date yet");
    else if (task.priority === "high") parts.push("High priority");
    if (task.datetime) parts.push(`Reminder ${formatDate(task.datetime)}`);
  }
  return parts.filter(Boolean).join(" · ") || null;
}

// Everything ahead in one list, tasks and events together by day, under a
// calendar that jumps to a day when it's tapped.
export default function TaskListScreen({ navigation }: Props) {
  const { recordCompletion, recordUncompletion, undoCount } = useAccomplishments();
  const [mode, setMode] = useCalendarMode();
  const [pickedDay, setPickedDay] = useState(() => new Date());
  const [visibleDay, setVisibleDay] = useState(() => new Date());
  const [open, setOpen] = useState<TaskRow[]>([]);
  // Everything dated in the calendar's weeks, done or not: for days gone by.
  const [dated, setDated] = useState<TaskRow[]>([]);
  // Null until the user folds or unfolds it.
  const [anytimeChoice, setAnytimeChoice] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const externalUntil = addDays(today, UPCOMING_DAYS);
  const range = visibleRange(visibleDay);
  const upcomingCalendar = useExternalEvents(today, externalUntil);
  const visibleCalendar = useExternalEvents(range.from, range.to);

  const external = useMemo(() => {
    const byId = new Map([...upcomingCalendar.events, ...visibleCalendar.events].map((e) => [e.id, e]));
    return withoutDuplicates([...byId.values()], [...open, ...dated]);
  }, [upcomingCalendar.events, visibleCalendar.events, open, dated]);
  const sections = buildAgenda({ open, dated, external, pickedDay, externalUntil, now });
  const marked = useMemo(
    () => new Set([...markedDays(open, dated, new Date()), ...coveredDays(external)]),
    [open, dated, external]
  );
  const isEmpty = open.length === 0 && external.length === 0;
  // Folded so it can't push the coming days out of reach, unless it's all there is.
  const isAnytimeOpen = anytimeChoice ?? !sections.some((s) => s.kind !== "anytime" && s.items.length > 0);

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
    if (id === datedRequest.current && !fetchError) setDated((data ?? []) as TaskRow[]);
  }, [fromIso, toIso]);

  // Quiet after the first time, so coming back keeps the place in the list.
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
    upcomingCalendar.refresh();
    visibleCalendar.refresh();
    await Promise.all([loadOpen(), loadDated()]);
    setIsRefreshing(false);
  }

  // --- Jumping to a day ---

  const scrollRef = useRef<ScrollView>(null);
  useScrollToTop(scrollRef);
  const offsets = useRef<Record<string, number>>({});
  // The section being jumped to. Kept until the list settles: a day that wasn't
  // listed has no position yet, and adding or dropping one moves the others.
  const jumpTarget = useRef<string | null>(null);
  const jumpTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => jumpTimers.current.forEach(clearTimeout), []);

  function jump() {
    const y = jumpTarget.current ? offsets.current[jumpTarget.current] : undefined;
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 4), animated: true });
  }

  function pickDay(day: Date) {
    setPickedDay(day);
    setVisibleDay(day);
    const key = dayKey(day);
    if (!sections.some((s) => s.key === key)) delete offsets.current[key];
    jumpTarget.current = key;
    jumpTimers.current.forEach(clearTimeout);
    jumpTimers.current = [setTimeout(jump, 60), setTimeout(() => (jumpTarget.current = null), 800)];
  }

  function changeMode(next: CalendarMode) {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    // Folding lands on the picked day's week if that's in the month on show.
    if (next === "week" && dayKey(pickedDay).slice(0, 7) === dayKey(visibleDay).slice(0, 7)) setVisibleDay(pickedDay);
    setMode(next);
  }

  // --- Acting on a row ---

  const openArchive = useCallback(() => navigation.navigate("Archive"), [navigation]);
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
        <Ionicons name="archive-outline" size={22} color={colors.textSecondary} />
      </Pressable>
    );
    navigation.setOptions({
      headerRight: () => archive,
      // iOS 26 otherwise draws a glass circle behind header buttons.
      unstable_headerRightItems: () => [{ type: "custom", element: archive, hidesSharedBackground: true }],
    });
  }, [navigation, openArchive]);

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
    configureRemovalAnimation();
    setOpen((prev) => [...prev.filter((t) => t.id !== task.id), ...(next ? [next] : [])]);
    loadDated();
    return true;
  }

  async function handleDelete(task: TaskRow) {
    const { deleted, error: deleteError } = await deleteTask(task);
    if (deleteError) Alert.alert("Couldn't delete it", deleteError);
    if (!deleted) return;
    configureRemovalAnimation();
    setOpen((prev) => prev.filter((t) => t.id !== task.id));
    setDated((prev) => prev.filter((t) => t.id !== task.id));
  }

  function renderSection(section: AgendaSection) {
    const isPicked = section.day !== null && dayKey(section.day) === dayKey(pickedDay);
    const isToday = section.day !== null && dayKey(section.day) === dayKey(now);
    const isFolded = section.kind === "anytime" && !isAnytimeOpen;
    return (
      <View
        key={section.key}
        style={styles.section}
        onLayout={(e) => {
          offsets.current[section.key] = e.nativeEvent.layout.y;
          if (section.key === jumpTarget.current) jump();
        }}
      >
        {section.kind === "anytime" ? (
          <Pressable
            onPress={() => {
              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
              setAnytimeChoice(!isAnytimeOpen);
            }}
            style={({ pressed }) => [styles.sectionHeader, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ expanded: isAnytimeOpen }}
            accessibilityLabel={`Anytime, ${section.items.length}`}
          >
            <Text style={styles.sectionTitle}>
              Anytime <Text style={styles.count}>{section.items.length}</Text>
            </Text>
            <Ionicons name={isFolded ? "chevron-down" : "chevron-up"} size={16} color={colors.textSecondary} />
          </Pressable>
        ) : (
          <View style={styles.sectionHeader}>
            <Text
              style={[styles.sectionTitle, section.kind === "overdue" && styles.overdue, isPicked && styles.picked]}
              accessibilityRole="header"
            >
              {section.title}
            </Text>
            {section.day && (isToday || isPicked) && (
              <Pressable
                onPress={() => navigation.navigate("DaySchedule", { date: section.day!.toISOString() })}
                hitSlop={10}
                style={({ pressed }) => [styles.dayView, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Day view, ${section.title}`}
              >
                <Ionicons name="time-outline" size={15} color={colors.accentDark} />
                <Text style={styles.dayViewText}>Day view</Text>
              </Pressable>
            )}
          </View>
        )}
        {isFolded ? null : section.items.length === 0 ? (
          <Text style={styles.nothing}>{section.kind === "past" ? "Nothing on this day." : "Nothing planned."}</Text>
        ) : (
          <View style={styles.card}>
            {section.items.map((item, i) =>
              item.kind === "external" ? (
                <ExternalAgendaRow key={item.event.id} event={item.event} day={section.day!} isFirst={i === 0} />
              ) : (
                <TaskAgendaRow
                  key={item.task.id}
                  task={item.task}
                  meta={rowMeta(section, item.task, now)}
                  detail={rowDetail(section, item.task)}
                  isUrgent={section.kind === "overdue"}
                  isFirst={i === 0}
                  onOpen={() => navigation.navigate("EditTask", { task: item.task })}
                  onToggle={() => handleToggle(item.task)}
                  onDelete={() => handleDelete(item.task)}
                />
              )
            )}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CalendarStrip
        mode={mode}
        onModeChange={changeMode}
        visibleDay={visibleDay}
        onVisibleDayChange={setVisibleDay}
        selectedDay={pickedDay}
        onSelectDay={pickDay}
        marked={marked}
      />
      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          onScrollBeginDrag={() => (jumpTarget.current = null)}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={colors.accent} />}
        >
          {error && <Text style={styles.error}>{error}</Text>}
          {sections.map(renderSection)}
          {isEmpty && !error && (
            <Pressable
              onPress={() => (navigation.getParent() as any)?.navigate("New Task")}
              style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={18} color={colors.onSurfaceInverse} />
              <Text style={styles.addButtonText}>Add a task or event</Text>
            </Pressable>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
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
    // Room for the last days to scroll up near the top when picked.
    paddingBottom: 160,
  },
  error: {
    color: colors.danger,
    marginBottom: 12,
  },
  section: {
    marginBottom: 20,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 28,
    marginBottom: 6,
  },
  sectionTitle: {
    flexShrink: 1,
    fontSize: type.body,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  overdue: {
    color: colors.warning,
  },
  picked: {
    color: colors.accent,
  },
  count: {
    fontWeight: "400",
    color: colors.textSecondary,
  },
  dayView: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dayViewText: {
    fontSize: type.caption,
    fontWeight: "700",
    color: colors.accentDark,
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
