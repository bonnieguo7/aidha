import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import HabitBarItem from "./HabitBarItem";
import { habitColorsFor } from "../lib/habitLook";
import { periodPhrase } from "../lib/habits";
import { summarizeHabits } from "../lib/habitSummary";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import { useHabits } from "../lib/useHabits";
import type { HabitRow } from "../types/habit";
import { useSky } from "../lib/SkyContext";
import { skyChip } from "../lib/sky";
import { habitPalettes } from "../lib/theme";

// The Habits tab: a progress bar for every habit, done-for-now ones included,
// under a button for starting a new one. Each can be checked off here or opened.
// They keep their order as they're done, so nothing moves out from under a tap.
export default function HabitList({
  onSelectHabit,
  onNewHabit,
}: {
  onSelectHabit: (habit: HabitRow) => void;
  onNewHabit: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  // Finishing one lights its trophy, which is celebration enough without a stamp.
  const { statuses, isLoading, error, reload, checkIn, uncheck, busyIds } = useHabits({ stamp: false });
  const habitColors = habitColorsFor(
    statuses.map((s) => s.habit.id),
    habitPalettes[useSky().period]
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { sky } = useSky();

  async function handleRefresh() {
    setIsRefreshing(true);
    await reload();
    setIsRefreshing(false);
  }

  async function run(action: (habit: HabitRow) => Promise<string | null>, habit: HabitRow) {
    const failure = await action(habit);
    if (failure) Alert.alert("Couldn't save that", failure);
  }

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={sky.ink} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.list}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={sky.ink} />}
    >
      {error && <Text style={styles.error}>{error}</Text>}
      {statuses.length > 0 && (
        <>
          <View style={styles.headerRow}>
            <View style={styles.counts}>
              {summarizeHabits(statuses).map(({ cadence, done, total, headline }) => (
                <Text key={cadence} style={[styles.count, { color: sky.muted }]} accessibilityLabel={headline}>
                  <Text style={[styles.countNumber, { color: sky.ink }]}>
                    {done}/{total}
                  </Text>{" "}
                  {periodPhrase(cadence)}
                </Text>
              ))}
            </View>
            <Pressable onPress={onNewHabit} style={styles.newButton} hitSlop={6} accessibilityRole="button">
              <Ionicons name="add" size={16} color={colors.onSurfaceInverse} />
              <Text style={styles.newButtonText}>New habit</Text>
            </Pressable>
          </View>
          <View style={styles.rows}>
            {statuses.map((status, i) => (
              <HabitBarItem
                key={status.habit.id}
                status={status}
                color={habitColors[i]}
                busy={busyIds.has(status.habit.id)}
                onCheckIn={() => run(checkIn, status.habit)}
                onUncheck={() => run(uncheck, status.habit)}
                onPress={() => onSelectHabit(status.habit)}
              />
            ))}
          </View>
          <Text style={[styles.hint, { color: sky.muted }]}>Tap a circle to check in, or hold it to undo. Tap a habit to see more.</Text>
        </>
      )}
      {statuses.length === 0 && !error && (
        <View style={styles.empty}>
          <Ionicons name="flame-outline" size={28} color={sky.muted} />
          <Text style={[styles.emptyTitle, { color: sky.ink }]}>No habits yet</Text>
          <Text style={[styles.emptyText, { color: sky.muted }]}>
            Pick from popular ones like sleep, water and exercise, or make your own.
          </Text>
          <Pressable onPress={onNewHabit} style={[styles.newButton, styles.emptyButton]} accessibilityRole="button">
            <Ionicons name="add" size={16} color={colors.onSurfaceInverse} />
            <Text style={styles.newButtonText}>Start a habit</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  list: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 12,
  },
  rows: {
    gap: 10,
  },
  hint: {
    fontSize: type.caption,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: 12,
  },
  // Wraps between counts, not inside one.
  counts: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 14,
    rowGap: 2,
  },
  count: {
    fontSize: type.body,
    color: colors.textSecondary,
  },
  countNumber: {
    fontWeight: "700",
    color: colors.textPrimary,
  },
  newButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  newButtonText: {
    color: colors.onSurfaceInverse,
    fontSize: type.body,
    fontWeight: "700",
  },
  emptyButton: {
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  error: {
    ...skyChip(colors),
    color: colors.danger,
    fontSize: type.body,
    marginBottom: 12,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  emptyText: {
    fontSize: type.body,
    color: colors.textSecondary,
    textAlign: "center",
    lineHeight: 20,
  },
});
