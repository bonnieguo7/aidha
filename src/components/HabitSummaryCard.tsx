import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { summarizeHabits } from "../lib/habitSummary";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { HabitStatus } from "../lib/useHabits";
import ProgressRing from "./ProgressRing";

// Today's one-glance view of habits: a ring for the day, and smaller ones for the
// week and month if there are habits for those. Checking in happens on the Habits page,
// which tapping it opens. Renders nothing if the user has no habits.
export default function HabitSummaryCard({
  statuses,
  onPress,
  labelColor,
}: {
  statuses: HabitStatus[];
  onPress: () => void;
  labelColor?: string;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  if (statuses.length === 0) return null;
  const periods = summarizeHabits(statuses);
  const isOnly = periods.length === 1;

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={styles.dot} />
        <Text style={[styles.label, { color: labelColor ?? colors.textSecondary }]}>Habits</Text>
      </View>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Habits: ${periods.map((p) => `${p.headline}. ${p.detail}`).join(". ")}`}
        accessibilityHint="Opens your habits"
      >
        <View style={styles.periods}>
          {periods.map(({ cadence, done, total, headline, detail }) => (
            <View key={cadence} style={styles.period}>
              <ProgressRing value={done / total} label={`${done}/${total}`} size={isOnly ? 60 : 46} stroke={isOnly ? 6 : 5} />
              <View style={styles.text}>
                <Text style={[styles.headline, !isOnly && styles.headlineSmall]}>{headline}</Text>
                <Text style={styles.detail} numberOfLines={2}>
                  {detail}
                </Text>
              </View>
            </View>
          ))}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.textSecondary,
  },
  label: {
    fontSize: type.caption,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    padding: 14,
  },
  pressed: {
    opacity: 0.6,
  },
  periods: {
    flex: 1,
    gap: 14,
  },
  period: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  text: {
    flex: 1,
  },
  headline: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  headlineSmall: {
    fontSize: type.body,
  },
  detail: {
    fontSize: type.caption,
    lineHeight: 18,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
