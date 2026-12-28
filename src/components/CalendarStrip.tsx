import { Ionicons } from "@expo/vector-icons";
import { useRef } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { monthCells, step, weekDays, type CalendarMode } from "../lib/calendarGrid";
import { dayKey } from "../lib/habits";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

const WEEKDAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];
const SWIPE_THRESHOLD = 40;

interface Props {
  mode: CalendarMode;
  onModeChange: (mode: CalendarMode) => void;
  // The calendar shows the week or month it's in.
  selectedDay: Date;
  onSelectDay: (day: Date) => void;
  // Moving to another week or month, which selects a day in it.
  onStep: (day: Date) => void;
  onToday: () => void;
  // Marks the selected day's whole week as well as the day.
  selectsWeek: boolean;
  // Days with something on them, as dayKeys.
  marked: Set<string>;
}

// The calendar above the schedule: one week that opens into the whole month.
// Swipe sideways to move through time, down or up to open or fold it.
export default function CalendarStrip(props: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { mode, onModeChange, selectedDay, onSelectDay, onStep, onToday, selectsWeek, marked } = props;
  const isMonth = mode === "month";
  const today = new Date();
  const cells = isMonth ? monthCells(selectedDay) : weekDays(selectedDay);
  const selectedWeek = selectsWeek ? new Set(weekDays(selectedDay).map(dayKey)) : null;
  const canReturn = selectedWeek ? !selectedWeek.has(dayKey(today)) : dayKey(selectedDay) !== dayKey(today);

  // The responder is made once, so it reads the latest props from here.
  const latest = useRef(props);
  latest.current = props;

  // Claimed in the capture phase, and only once a drag is under way: each day is
  // a Pressable that would otherwise keep the touch. A plain tap still reaches it.
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.max(Math.abs(g.dx), Math.abs(g.dy)) > 15,
      onPanResponderTerminationRequest: () => true,
      onPanResponderRelease: (_, g) => {
        const now = latest.current;
        if (Math.abs(g.dx) > Math.abs(g.dy)) {
          if (Math.abs(g.dx) >= SWIPE_THRESHOLD) {
            now.onStep(step(now.selectedDay, now.mode, g.dx < 0 ? 1 : -1));
          }
        } else if (Math.abs(g.dy) >= SWIPE_THRESHOLD) {
          const next = g.dy > 0 ? "month" : "week";
          if (next !== now.mode) now.onModeChange(next);
        }
      },
    })
  ).current;

  const arrow = (by: 1 | -1) => (
    <Pressable
      onPress={() => onStep(step(selectedDay, mode, by))}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${by === 1 ? "Next" : "Previous"} ${mode}`}
    >
      <Ionicons name={by === 1 ? "chevron-forward" : "chevron-back"} size={18} color={colors.textSecondary} />
    </Pressable>
  );

  return (
    <View style={styles.container} {...panResponder.panHandlers}>
      <View style={styles.header}>
        <Pressable
          onPress={() => onModeChange(isMonth ? "week" : "month")}
          hitSlop={{ top: 6, bottom: 6, right: 8 }}
          style={({ pressed }) => [styles.monthButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityState={{ expanded: isMonth }}
          accessibilityHint={isMonth ? "Shows one week" : "Shows the whole month"}
        >
          <Text style={styles.monthLabel}>
            {selectedDay.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </Text>
          <Ionicons name={isMonth ? "chevron-up" : "chevron-down"} size={16} color={colors.accent} />
        </Pressable>
        <View style={styles.headerRight}>
          {canReturn && (
            <Pressable
              onPress={onToday}
              hitSlop={{ top: 8, bottom: 8 }}
              style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Go to today"
            >
              <Text style={styles.todayText}>Today</Text>
            </Pressable>
          )}
          {arrow(-1)}
          {arrow(1)}
        </View>
      </View>

      <View style={styles.row}>
        {WEEKDAY_LABELS.map((label, i) => (
          <Text key={i} style={styles.weekday} accessible={false}>
            {label}
          </Text>
        ))}
      </View>
      <View style={styles.row}>
        {cells.map((day, i) => {
          if (!day) return <View key={i} style={styles.cell} />;
          const isSelected = dayKey(day) === dayKey(selectedDay);
          const inWeek = selectedWeek?.has(dayKey(day)) ?? false;
          const isToday = dayKey(day) === dayKey(today);
          const hasItems = marked.has(dayKey(day));
          return (
            <Pressable
              key={i}
              onPress={() => onSelectDay(day)}
              style={[
                styles.cell,
                inWeek && styles.cellInWeek,
                inWeek && day.getDay() === 0 && styles.weekStart,
                inWeek && day.getDay() === 6 && styles.weekEnd,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityHint={selectsWeek ? "Shows this day in its week" : "Shows only this day"}
              accessibilityLabel={`${day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}${isToday ? ", today" : ""}${hasItems ? ", has items" : ""}`}
            >
              <View style={[styles.circle, isToday && styles.circleToday, isSelected && styles.circleSelected]}>
                <Text style={[styles.number, isToday && styles.numberToday, isSelected && styles.numberSelected]}>
                  {day.getDate()}
                </Text>
              </View>
              <View style={[styles.dot, hasItems && styles.dotVisible]} />
            </Pressable>
          );
        })}
      </View>
      {/* A cue that the calendar can be pulled; the month's name does the same. */}
      <View style={styles.handle} />
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    marginHorizontal: 12,
    borderRadius: radius.large,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 40,
  },
  monthButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingLeft: 6,
  },
  monthLabel: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
  },
  todayButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginRight: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  todayText: {
    fontSize: type.caption,
    fontWeight: "700",
    color: colors.accentDark,
  },
  arrow: {
    width: 36,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.5,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  weekday: {
    width: `${100 / 7}%`,
    textAlign: "center",
    fontSize: type.micro,
    color: colors.textSecondary,
  },
  cell: {
    width: `${100 / 7}%`,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  cellInWeek: {
    backgroundColor: colors.accentSoft,
  },
  weekStart: {
    borderTopLeftRadius: radius.medium,
    borderBottomLeftRadius: radius.medium,
  },
  weekEnd: {
    borderTopRightRadius: radius.medium,
    borderBottomRightRadius: radius.medium,
  },
  circle: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  circleToday: {
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  circleSelected: {
    backgroundColor: colors.accent,
  },
  number: {
    fontSize: type.body,
    color: colors.textPrimary,
  },
  numberToday: {
    color: colors.accent,
    fontWeight: "700",
  },
  numberSelected: {
    color: colors.onSurfaceInverse,
    fontWeight: "700",
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: radius.pill,
    marginTop: 2,
  },
  dotVisible: {
    backgroundColor: colors.accent,
  },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    marginTop: 6,
    marginBottom: 8,
  },
});
