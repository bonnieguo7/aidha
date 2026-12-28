import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import HabitList from "../components/HabitList";
import type { TasksStackParamList } from "../navigation/types";
import SkyScreen from "../components/SkyScreen";

type Props = NativeStackScreenProps<TasksStackParamList, "HabitsHome">;

// The Habits tab's first screen.
export default function HabitsScreen({ navigation }: Props) {
  return (
    <SkyScreen>
      <HabitList
        onSelectHabit={(habit) => navigation.navigate("HabitDetail", { habit })}
        onNewHabit={() => navigation.navigate("NewHabit")}
      />
    </SkyScreen>
  );
}

