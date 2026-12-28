import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { amountLabel } from "../lib/habitAmount";
import { habitIcon } from "../lib/habitLook";
import { cadenceLabel, progressLabel, streakLabel } from "../lib/habits";
import { radius, type, HabitColor, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { HabitStatus } from "../lib/useHabits";
import HabitBar from "./HabitBar";

// One habit on the Habits page. The circle checks in; anywhere else opens the
// habit. The circle works as it does in the check-in: a tap on a done habit
// takes back the latest check-in, and so does a long press on one partway there.
export default function HabitBarItem({
  status,
  color,
  busy,
  onCheckIn,
  onUncheck,
  onPress,
}: {
  status: HabitStatus;
  color: HabitColor;
  busy: boolean;
  onCheckIn: () => void;
  onUncheck: () => void;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { habit, progress, amount } = status;
  const isSeveral = progress.target > 1;
  const isPartway = progress.done > 0 && !progress.met;
  const now = progress.met || isSeveral
    ? progressLabel(habit.cadence, progress)
    : amount
      ? `${amountLabel(amount)} today`
      : cadenceLabel(habit.cadence, 1);
  const streak = progress.streak > 0 ? streakLabel(habit.cadence, progress.streak) : null;

  return (
    <View style={styles.row}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${habit.title}, ${now}${streak ? `, ${streak} in a row` : ""}`}
        accessibilityHint="Opens the habit"
      >
        <Text style={styles.title} numberOfLines={2}>
          {habit.title}
        </Text>
        <Text style={styles.details}>
          {now}
          {streak && ` · 🔥 ${streak}`}
        </Text>
        <HabitBar
          value={amount ? amount.done / amount.target : progress.done / progress.target}
          done={progress.met}
          icon={habitIcon(habit)}
          color={color}
        />
      </Pressable>
      <Pressable
        onPress={progress.met ? onUncheck : onCheckIn}
        onLongPress={isPartway ? onUncheck : undefined}
        disabled={busy}
        hitSlop={{ top: 20, bottom: 20, left: 6, right: 14 }}
        style={({ pressed }) => [
          styles.check,
          { borderColor: color.strong },
          progress.met && { backgroundColor: color.strong },
          pressed && styles.pressed,
        ]}
        accessibilityRole="checkbox"
        accessibilityLabel={habit.title}
        accessibilityHint={progress.met ? "Unchecks it" : "Checks in"}
        accessibilityState={{ disabled: busy, checked: progress.met ? true : isPartway ? "mixed" : false }}
        accessibilityActions={isPartway ? [{ name: "undo", label: "Undo last check-in" }] : undefined}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "undo") onUncheck();
        }}
      >
        {busy ? (
          <ActivityIndicator size="small" color={progress.met ? colors.onSurfaceInverse : color.strong} />
        ) : progress.met ? (
          <Ionicons name="checkmark" size={22} color={colors.onSurfaceInverse} />
        ) : (
          // An empty circle to tick, or a plus when each tap adds one of several.
          isSeveral && <Ionicons name="add" size={22} color={color.strong} />
        )}
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
  },
  body: {
    flex: 1,
    paddingVertical: 12,
  },
  pressed: {
    opacity: 0.6,
  },
  title: {
    fontSize: type.large,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  details: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  check: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
