import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useState } from "react";
import HabitRingItem from "./HabitRingItem";
import { colors, radius, type } from "../lib/theme";
import { useHabits } from "../lib/useHabits";
import type { HabitRow } from "../types/habit";

// From this text size up, two rings to a row so names have room.
const LARGE_TEXT_SCALE = 1.35;

// The Habits tab: a progress ring for every habit, done-for-now ones included,
// under a button for starting a new one. They keep their order as they're done,
// so nothing moves out from under a tap.
export default function HabitList({
  onSelectHabit,
  onNewHabit,
}: {
  onSelectHabit: (habit: HabitRow) => void;
  onNewHabit: () => void;
}) {
  const { statuses, isLoading, error, reload, checkIn, uncheck, busyIds } = useHabits();
  const { fontScale } = useWindowDimensions();
  const itemWidth = fontScale >= LARGE_TEXT_SCALE ? "50%" : "33.33%";
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function handleRefresh() {
    setIsRefreshing(true);
    await reload();
    setIsRefreshing(false);
  }

  async function handleCheckIn(habit: HabitRow) {
    const checkInError = await checkIn(habit);
    if (checkInError) Alert.alert("Couldn't check in", checkInError);
  }

  async function handleUncheck(habit: HabitRow) {
    const uncheckError = await uncheck(habit);
    if (uncheckError) Alert.alert("Couldn't uncheck it", uncheckError);
  }

  const doneCount = statuses.filter((s) => s.progress.met).length;

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.list}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={colors.accent} />}
    >
      {error && <Text style={styles.error}>{error}</Text>}
      {statuses.length > 0 && (
        <>
          <View style={styles.headerRow}>
            <Text style={styles.summary}>
              {doneCount} of {statuses.length} done for now
            </Text>
            <Pressable onPress={onNewHabit} style={styles.newButton} hitSlop={6} accessibilityRole="button">
              <Ionicons name="add" size={16} color={colors.onSurfaceInverse} />
              <Text style={styles.newButtonText}>New habit</Text>
            </Pressable>
          </View>
          <View style={styles.grid}>
            {statuses.map((status) => (
              <View key={status.habit.id} style={{ width: itemWidth }}>
                <HabitRingItem
                  status={status}
                  busy={busyIds.has(status.habit.id)}
                  onCheckIn={() => handleCheckIn(status.habit)}
                  onUncheck={() => handleUncheck(status.habit)}
                  onPress={() => onSelectHabit(status.habit)}
                />
              </View>
            ))}
          </View>
          <Text style={styles.hint}>Tap a ring to check in, or a name to see more.</Text>
        </>
      )}
      {statuses.length === 0 && !error && (
        <View style={styles.empty}>
          <Ionicons name="flame-outline" size={28} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>No habits yet</Text>
          <Text style={styles.emptyText}>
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

const styles = StyleSheet.create({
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
    marginBottom: 12,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 20,
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    paddingVertical: 18,
    paddingHorizontal: 6,
  },
  hint: {
    fontSize: type.caption,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: 12,
  },
  summary: {
    fontSize: type.body,
    color: colors.textSecondary,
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
