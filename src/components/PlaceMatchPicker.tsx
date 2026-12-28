import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { PlaceMatch } from "../lib/resolvePlace";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// Under a new task's card: the real place found for what the user typed, with
// any other likely ones and the option to keep their own words.
export default function PlaceMatchPicker({
  typed,
  finding,
  matches,
  selected,
  onSelect,
}: {
  typed: string;
  finding: boolean;
  matches: PlaceMatch[];
  // Index into matches, or -1 to keep what was typed.
  selected: number;
  onSelect: (index: number) => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  if (finding) {
    return (
      <View style={styles.status}>
        <ActivityIndicator size="small" color={colors.textSecondary} />
        <Text style={styles.statusText}>Finding "{typed}"…</Text>
      </View>
    );
  }
  if (matches.length === 0) {
    return (
      <View style={styles.status}>
        <Ionicons name="alert-circle-outline" size={15} color={colors.warning} />
        <Text style={styles.statusText}>Couldn't find that place, so it'll be saved as you typed it.</Text>
      </View>
    );
  }

  const options = [
    ...matches.map((m, index) => ({ index, title: m.name, detail: m.address })),
    { index: -1, title: "Keep what I typed", detail: typed },
  ];
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Location</Text>
      {options.map((option, i) => {
        const isSelected = option.index === selected;
        return (
          <Pressable
            key={option.index}
            onPress={() => onSelect(option.index)}
            style={[styles.row, i > 0 && styles.rowBorder]}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
          >
            <Ionicons
              name={isSelected ? "radio-button-on" : "radio-button-off"}
              size={18}
              color={isSelected ? colors.accent : colors.textMuted}
            />
            <View style={styles.flex}>
              <Text style={styles.title}>{option.title}</Text>
              {option.detail && (
                <Text style={styles.detail} numberOfLines={2}>
                  {option.detail}
                </Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    marginLeft: 4,
  },
  statusText: {
    flexShrink: 1,
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  card: {
    marginTop: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  heading: {
    fontSize: type.caption,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: colors.textMuted,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  flex: {
    flex: 1,
  },
  title: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  detail: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 1,
  },
});
