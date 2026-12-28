import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { isBirthday } from "../lib/birthdays";
import { radius, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// What stands where a task has its circle. Every event looks the same, whichever
// calendar it's from; only a birthday differs, with a cake.
export default function EventIcon({
  title,
  calendarTitle,
  isOver = false,
}: {
  title: string;
  calendarTitle?: string | null;
  // Muted, for one that has already happened.
  isOver?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const color = isOver ? colors.textMuted : colors.accent;
  return (
    <View style={[styles.circle, isOver && styles.circleOver]}>
      {isBirthday(title, calendarTitle) ? (
        <MaterialCommunityIcons name="cake-variant-outline" size={19} color={color} />
      ) : (
        <Ionicons name="calendar-outline" size={16} color={color} />
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  circle: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  circleOver: {
    backgroundColor: colors.background,
  },
});
