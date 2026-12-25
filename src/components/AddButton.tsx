import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors, radius, type } from "../lib/theme";

// Opens the form for adding a task or event by hand (see openManualForm).
export default function AddButton({ onPress, day }: { onPress: () => void; day?: string }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={day ? `Add a task or event on ${day}` : "Add a task or event"}
    >
      <Ionicons name="add" size={18} color={colors.accentDark} />
      <Text style={styles.text} maxFontSizeMultiplier={1.6}>
        Add
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingLeft: 8,
    paddingRight: 12,
  },
  pressed: {
    opacity: 0.5,
  },
  text: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.accentDark,
  },
});
