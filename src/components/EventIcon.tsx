import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { isBirthday } from "../lib/birthdays";
import { colors, radius } from "../lib/theme";

// What stands where a task has its circle. Every event looks the same, whichever
// calendar it's from; only a birthday differs, with a cake.
export default function EventIcon({ title, calendarTitle }: { title: string; calendarTitle?: string | null }) {
  return (
    <View style={styles.circle}>
      {isBirthday(title, calendarTitle) ? (
        <MaterialCommunityIcons name="cake-variant-outline" size={19} color={colors.accent} />
      ) : (
        <Ionicons name="calendar-outline" size={16} color={colors.accent} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
});
