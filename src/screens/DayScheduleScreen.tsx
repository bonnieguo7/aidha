import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { StyleSheet, View } from "react-native";
import DayView from "../components/DayView";
import { colors } from "../lib/theme";
import type { TasksStackParamList } from "../navigation/types";

type Props = NativeStackScreenProps<TasksStackParamList, "DaySchedule">;

// One day hour by hour, with arrows to the days around it.
export default function DayScheduleScreen({ route, navigation }: Props) {
  return (
    <View style={styles.container}>
      <DayView
        initialDate={new Date(route.params.date)}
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
