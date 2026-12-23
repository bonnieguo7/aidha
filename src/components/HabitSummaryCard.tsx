import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { summarizeToday } from "../lib/habitSummary";
import { colors, radius, type } from "../lib/theme";
import type { HabitStatus } from "../lib/useHabits";
import ProgressRing from "./ProgressRing";

// Today's one-glance view of habits. Checking in happens on the Habits page,
// which tapping it opens. Renders nothing if the user has no habits.
export default function HabitSummaryCard({ statuses, onPress }: { statuses: HabitStatus[]; onPress: () => void }) {
  if (statuses.length === 0) return null;
  const { done, total, headline, detail } = summarizeToday(statuses);

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={styles.dot} />
        <Text style={styles.label}>Habits</Text>
      </View>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Habits: ${headline}. ${detail}`}
        accessibilityHint="Opens your habits"
      >
        <ProgressRing value={total > 0 ? done / total : 0} label={total > 0 ? `${done}/${total}` : "–"} size={60} stroke={6} />
        <View style={styles.text}>
          <Text style={styles.headline}>{headline}</Text>
          <Text style={styles.detail} numberOfLines={2}>
            {detail}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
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
  text: {
    flex: 1,
  },
  headline: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  detail: {
    fontSize: type.caption,
    lineHeight: 18,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
