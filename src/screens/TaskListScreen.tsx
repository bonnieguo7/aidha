import { Ionicons } from "@expo/vector-icons";
import { useEffect, useLayoutEffect, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import TaskSectionList from "../components/TaskSectionList";
import { colors, type } from "../lib/theme";
import type { TasksStackParamList } from "../navigation/types";

type Props = NativeStackScreenProps<TasksStackParamList, "TaskList">;

export default function TaskListScreen({ route, navigation }: Props) {
  const { initialViewMode, initialEventView } = route.params ?? {};
  // Archive isn't a separate tab/route (see navigation/types.ts) - it's this
  // same screen with completed=true, toggled via the header icon below.
  const [showArchive, setShowArchive] = useState(false);

  // Clear the params once they've been read below, so navigating here again
  // later with the same target view (e.g. tapping the calendar shortcut twice
  // with a manual switch away in between) still re-triggers it - otherwise an
  // unchanged prop value wouldn't re-fire TaskSectionList's effect.
  useEffect(() => {
    if (initialViewMode || initialEventView) {
      navigation.setParams({ initialViewMode: undefined, initialEventView: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialViewMode, initialEventView]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: showArchive ? "Archive" : "Tasks",
      headerRight: () => (
        <Pressable
          onPress={() => setShowArchive((prev) => !prev)}
          style={styles.headerAction}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Ionicons name={showArchive ? "list-outline" : "archive-outline"} size={18} color={colors.accent} />
          <Text style={styles.headerActionText}>{showArchive ? "Tasks" : "Archive"}</Text>
        </Pressable>
      ),
    });
  }, [navigation, showArchive]);

  return (
    <TaskSectionList
      completed={showArchive}
      initialViewMode={initialViewMode}
      initialEventView={initialEventView}
      onAddTask={() => (navigation.getParent() as any)?.navigate("New Task")}
      onSelectTask={(task) => navigation.navigate("EditTask", { task })}
    />
  );
}

const styles = StyleSheet.create({
  headerAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginRight: 12,
  },
  headerActionText: {
    color: colors.accent,
    fontSize: type.body,
    fontWeight: "600",
  },
});
