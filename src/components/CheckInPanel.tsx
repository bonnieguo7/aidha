import { useFocusEffect, useNavigation, type NavigationProp, type ParamListBase } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import HabitChecklist from "./HabitChecklist";
import { tasksLeftOn } from "../lib/checkIns";
import { supabase } from "../lib/supabase";
import { radius, type, type Palette } from "../lib/theme";
import { useStyles } from "../lib/useTheme";
import { useHabits } from "../lib/useHabits";
import type { HabitRow } from "../types/habit";
import type { TaskRow } from "../types/task";
import { useSky } from "../lib/SkyContext";
import { skyChip } from "../lib/sky";

const MAX_TASKS = 6;

function greeting(now: Date): string {
  if (now.getHours() < 12) return "Quick morning check-in";
  if (now.getHours() < 17) return "Afternoon check-in";
  return "Evening check-in";
}

// What a tapped check-in opens in the chat: the habits, tickable right there,
// and the tasks still left today. Built from how things stand now, not from
// what the notification said. The user can also just reply.
export default function CheckInPanel() {
  const styles = useStyles(makeStyles);
  const { sky } = useSky();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { statuses, busyIds, checkIn, uncheck, error } = useHabits();
  const [tasks, setTasks] = useState<TaskRow[]>([]);

  useFocusEffect(
    useCallback(() => {
      supabase
        .from("tasks")
        .select("*")
        .eq("is_completed", false)
        .then(({ data }) => {
          const now = new Date();
          setTasks(tasksLeftOn((data ?? []) as TaskRow[], now, now));
        });
    }, [])
  );

  async function run(action: (habit: HabitRow) => Promise<string | null>, habit: HabitRow) {
    const failure = await action(habit);
    if (failure) Alert.alert("Couldn't save that", failure);
  }

  const open = statuses.filter((s) => !s.progress.met).length;
  // Habits wait until the afternoon.
  const morning = new Date().getHours() < 12;

  return (
    <View>
      <View style={styles.bubble}>
        <Text style={styles.text}>
          {greeting(new Date())} 👋{" "}
          {morning
            ? tasks.length > 0
              ? "Here's where today stands."
              : "Nothing due today so far."
            : open > 0
              ? "How are your habits going? Tick off what you've done."
              : "Your habits are all done for now."}
        </Text>
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      {!morning && (
        <HabitChecklist
          statuses={statuses}
          busyIds={busyIds}
          onCheckIn={(habit) => run(checkIn, habit)}
          onUncheck={(habit) => run(uncheck, habit)}
          onOpen={(habit) => navigation.navigate("Habits", { screen: "HabitDetail", params: { habit }, initial: false })}
        />
      )}
      {tasks.length > 0 && (
        <View style={styles.bubble}>
          <Text style={styles.text}>
            {[
              "Still on your list today:",
              ...tasks.slice(0, MAX_TASKS).map((t) => `• ${t.title}`),
              ...(tasks.length > MAX_TASKS ? [`…and ${tasks.length - MAX_TASKS} more`] : []),
            ].join("\n")}
          </Text>
        </View>
      )}
      <Text style={[styles.hint, { color: sky.muted }]}>You can also reply - "done with {tasks[0]?.title.toLowerCase() ?? "my run"}", "move it to tomorrow".</Text>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  bubble: {
    alignSelf: "flex-start",
    maxWidth: "92%",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.large,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 10,
  },
  text: {
    fontSize: type.body,
    lineHeight: 21,
    color: colors.textPrimary,
  },
  hint: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginBottom: 12,
    marginLeft: 4,
  },
  error: {
    ...skyChip(colors),
    color: colors.danger,
    marginBottom: 8,
  },
});
