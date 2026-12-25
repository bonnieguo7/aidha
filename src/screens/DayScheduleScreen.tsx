import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useLayoutEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import AddButton from "../components/AddButton";
import DayView from "../components/DayView";
import { openManualForm } from "../lib/openManualForm";
import { colors } from "../lib/theme";
import type { TasksStackParamList } from "../navigation/types";

type Props = NativeStackScreenProps<TasksStackParamList, "DaySchedule">;

// One day hour by hour, with arrows to the days around it.
export default function DayScheduleScreen({ route, navigation }: Props) {
  const [date, setDate] = useState(() => new Date(route.params.date));

  useLayoutEffect(() => {
    // This screen is in both the Today and the Schedule tab.
    const from = navigation.getState().routeNames.includes("TodayList") ? "Today" : "Tasks";
    const add = (
      <AddButton
        day={date.toLocaleDateString(undefined, { month: "long", day: "numeric" })}
        onPress={() => openManualForm(navigation, from, date)}
      />
    );
    navigation.setOptions({
      headerRight: () => add,
      // iOS 26 otherwise draws a glass circle behind header buttons.
      unstable_headerRightItems: () => [{ type: "custom", element: add, hidesSharedBackground: true }],
    });
  }, [navigation, date]);

  return (
    <View style={styles.container}>
      <DayView
        initialDate={new Date(route.params.date)}
        onDateChange={setDate}
        onOpenTask={(task) => navigation.navigate("EditTask", { task })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: 8,
  },
});
