import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { isBirthday } from "../lib/birthdays";
import {
  blockGeometry,
  buildDayBlocks,
  buildExternalBlocks,
  dayMinutes,
  getDayBounds,
  layoutBlocks,
  MINUTES_PER_DAY,
  type BlockGeometry,
  type PositionedBlock,
} from "../lib/dayLayout";
import { isPastEvent, itemEnd } from "../lib/duration";
import { eventsOnDay, isEventOver, timeLabel, tripDay, tripLabel, type ExternalEvent } from "../lib/externalEvents";
import { removeEventFromAidha } from "../lib/hiddenEvents";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { TaskRow } from "../types/task";
import { useOpenCalendarEvent } from "../lib/useOpenCalendarEvent";

const HOUR_HEIGHT = 60;
const PX_PER_MINUTE = HOUR_HEIGHT / 60;
const GRID_HEIGHT = MINUTES_PER_DAY * PX_PER_MINUTE;
const GUTTER_WIDTH = 56;
// Below this a block can't fit a second line, so title and time share one.
const TWO_LINE_MIN_HEIGHT = 44;
// Where an empty past/future day opens, so the working day is in view.
const DEFAULT_SCROLL_MINUTES = 7 * 60;

function formatTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatHourLabel(hour: number): string {
  return new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: "numeric" });
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

interface Props {
  date: Date;
  tasks: TaskRow[];
  // Events from the phone's calendars, shown read-only beside the tasks.
  external: ExternalEvent[];
  isLoaded: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenTask: (task: TaskRow) => void;
}

export default function DayTimeline({ date, tasks, external, isLoaded, isRefreshing, onRefresh, onOpenTask }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const openEvent = useOpenCalendarEvent();
  const scrollRef = useRef<ScrollView>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const [now, setNow] = useState(() => new Date());

  // Keeps the "now" line moving without the user having to refresh.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const { start: dayStart, end: dayEnd } = useMemo(() => getDayBounds(date), [date]);
  const blocks = useMemo(
    () => layoutBlocks([...buildDayBlocks(tasks, dayStart, dayEnd), ...buildExternalBlocks(external, dayStart, dayEnd)]),
    [tasks, external, dayStart, dayEnd]
  );
  // All-day events, and whatever runs over several days.
  const pinned = useMemo(
    () => eventsOnDay(external, dayStart).filter((e) => e.allDay || tripDay(e, dayStart)),
    [external, dayStart]
  );
  const showNowLine = isSameDay(date, now);
  const nowMinutes = dayMinutes(now, dayStart, dayEnd);

  // Once a day's data is in, bring the relevant part of the 24-hour grid into
  // view: the current time for today, otherwise the first thing on that day.
  useEffect(() => {
    if (!isLoaded) return;
    const firstBlockMinutes = blocks.length > 0 ? Math.min(...blocks.map((b) => b.startMinutes)) : null;
    const targetMinutes = showNowLine
      ? nowMinutes - 90
      : firstBlockMinutes !== null
        ? firstBlockMinutes - 60
        : DEFAULT_SCROLL_MINUTES;
    const timer = setTimeout(
      () => scrollRef.current?.scrollTo({ y: Math.max(0, targetMinutes * PX_PER_MINUTE), animated: false }),
      0
    );
    return () => clearTimeout(timer);
    // Re-centering on every data refresh or minute tick would yank the grid
    // out from under a user who's scrolled - only when the day changes (or its
    // data first arrives).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayStart.getTime(), isLoaded]);

  return (
    <View style={styles.scroll}>
      {/* Pinned above the grid, so it stays in view however far the day is scrolled. */}
      {pinned.length > 0 && (
        <View style={styles.allDayRow}>
          <Text style={styles.allDayLabel}>All day</Text>
          <View style={styles.allDayList}>
            {pinned.map((event) => {
              const isOver = isEventOver(event, dayStart, now);
              const trip = tripLabel(event, dayStart);
              return (
              <Pressable
                key={event.id}
                onPress={() => openEvent(event)}
                onLongPress={() => removeEventFromAidha(event)}
                style={[styles.allDayChip, isOver && styles.overBlock]}
                accessibilityRole="button"
                accessibilityValue={isOver ? { text: "Over" } : undefined}
              >
                {isBirthday(event.title, event.calendarTitle) && (
                  <MaterialCommunityIcons name="cake-variant-outline" size={15} color={isOver ? colors.textMuted : colors.accent} />
                )}
                <Text style={[styles.allDayText, isOver && styles.overTitle]} numberOfLines={1}>
                  {event.title}
                </Text>
                {trip && <Text style={[styles.tripText, isOver && styles.overMeta]}>{trip}</Text>}
              </Pressable>
              );
            })}
          </View>
        </View>
      )}
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
    >
      <View style={[styles.grid, { height: GRID_HEIGHT }]}>
        {Array.from({ length: 24 }, (_, hour) => (
          <View key={hour} style={[styles.hourRow, { top: hour * HOUR_HEIGHT }]}>
            <Text style={styles.hourLabel}>{hour === 0 ? "" : formatHourLabel(hour)}</Text>
            <View style={styles.hourLine} />
          </View>
        ))}

        <View style={styles.blocksArea} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
          {gridWidth > 0 &&
            blocks.map((block) => (
              <BlockView
                key={block.id}
                block={block}
                isOver={
                  block.kind === "external" ? isEventOver(block.external, dayStart, now) : isPastEvent(block.task, now)
                }
                geometry={blockGeometry(block, PX_PER_MINUTE, gridWidth)}
                onOpen={() => (block.kind === "external" ? openEvent(block.external) : onOpenTask(block.task))}
              />
            ))}
        </View>

        {showNowLine && (
          <View pointerEvents="none" style={[styles.nowLine, { top: nowMinutes * PX_PER_MINUTE }]}>
            <View style={styles.nowDot} />
            <View style={styles.nowRule} />
          </View>
        )}
      </View>
    </ScrollView>
    </View>
  );
}

function BlockView({
  block,
  isOver,
  geometry,
  onOpen,
}: {
  block: PositionedBlock;
  // An event that has already happened.
  isOver: boolean;
  geometry: BlockGeometry;
  onOpen: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const roomForTwoLines = geometry.height >= TWO_LINE_MIN_HEIGHT;

  // A calendar event looks like Aidha's own; its calendar's name says which it is.
  if (block.kind === "external") {
    const event = block.external;
    const time = timeLabel(event, new Date(event.start));
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityValue={isOver ? { text: "Over" } : undefined}
        onPress={onOpen}
        onLongPress={() => removeEventFromAidha(event)}
        style={[styles.block, styles.eventBlock, isOver && styles.overBlock, geometry]}
      >
        <View style={[styles.accentBar, { backgroundColor: isOver ? colors.border : colors.accent }]} />
        <View style={styles.blockBody}>
          <Text style={[styles.blockTitle, isOver && styles.overTitle]} numberOfLines={roomForTwoLines ? 2 : 1}>
            {roomForTwoLines ? event.title : `${event.title} · ${time}`}
          </Text>
          {roomForTwoLines && (
            <Text style={[styles.blockMeta, isOver && styles.overMeta]} numberOfLines={1}>
              {time} · {event.calendarTitle}
            </Text>
          )}
        </View>
      </Pressable>
    );
  }

  const { task } = block;
  const isEvent = block.kind === "event";
  // An event isn't something to finish, so it's never crossed out.
  const done = task.is_completed && !isEvent;
  // "7:00 PM - 8:30 PM" once it has a duration; just the start otherwise.
  const end = task.duration_minutes ? itemEnd(task) : null;
  const start = task.datetime
    ? formatTime(new Date(task.datetime)) + (end ? ` - ${formatTime(end)}` : "")
    : "";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityValue={isOver ? { text: "Over" } : undefined}
      onPress={onOpen}
      style={[
        styles.block,
        isEvent ? styles.eventBlock : styles.taskBlock,
        done && styles.doneBlock,
        isOver && styles.overBlock,
        geometry,
      ]}
    >
      <View style={[styles.accentBar, { backgroundColor: isOver ? colors.border : isEvent ? colors.accent : colors.textMuted }]} />
      <View style={styles.blockBody}>
        <Text
          style={[styles.blockTitle, done && styles.doneTitle, isOver && styles.overTitle]}
          numberOfLines={roomForTwoLines ? 2 : 1}
        >
          {roomForTwoLines ? task.title : `${task.title} · ${start}`}
        </Text>
        {roomForTwoLines && (
          <Text style={[styles.blockMeta, isOver && styles.overMeta]} numberOfLines={1}>
            {start}
            {task.location_raw_text ? ` · ${task.location_raw_text}` : ""}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  grid: {
    position: "relative",
    marginTop: 8,
  },
  hourRow: {
    position: "absolute",
    left: 0,
    right: 0,
    height: HOUR_HEIGHT,
    flexDirection: "row",
  },
  hourLabel: {
    width: GUTTER_WIDTH,
    paddingRight: 8,
    textAlign: "right",
    fontSize: type.micro,
    color: colors.textMuted,
    // Centers the label on the hour line instead of sitting under it.
    marginTop: -7,
  },
  hourLine: {
    flex: 1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  blocksArea: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: GUTTER_WIDTH,
    right: 16,
  },
  block: {
    position: "absolute",
    borderRadius: radius.small,
    overflow: "hidden",
    flexDirection: "row",
  },
  allDayRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 6,
    paddingRight: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  allDayLabel: {
    width: GUTTER_WIDTH,
    paddingRight: 8,
    paddingTop: 5,
    textAlign: "right",
    fontSize: type.micro,
    color: colors.textMuted,
  },
  allDayList: {
    flex: 1,
    gap: 4,
  },
  allDayChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.small,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  tripText: {
    marginLeft: "auto",
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  allDayText: {
    flexShrink: 1,
    fontSize: type.caption,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  eventBlock: {
    backgroundColor: colors.accentSoft,
  },
  taskBlock: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  doneBlock: {
    opacity: 0.55,
  },
  overBlock: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  overTitle: {
    color: colors.textMuted,
    fontWeight: "400",
  },
  overMeta: {
    color: colors.textMuted,
  },
  accentBar: {
    width: 4,
  },
  blockBody: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    justifyContent: "flex-start",
  },
  blockTitle: {
    fontSize: type.caption,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  doneTitle: {
    textDecorationLine: "line-through",
  },
  blockMeta: {
    fontSize: type.micro,
    color: colors.textSecondary,
    marginTop: 1,
  },
  nowLine: {
    position: "absolute",
    left: GUTTER_WIDTH - 5,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    // Centers the 10px dot on the line.
    marginTop: -5,
  },
  nowDot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
  },
  nowRule: {
    flex: 1,
    height: 2,
    backgroundColor: colors.danger,
  },
});
