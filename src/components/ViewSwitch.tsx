import { Pressable, StyleSheet, Text, View } from "react-native";
import { radius, type, type Palette } from "../lib/theme";
import { useStyles } from "../lib/useTheme";

// Switches between views of the same screen. The one style for that everywhere;
// picking a value in a form uses FieldEditorUI's SegmentedControl instead.
export default function ViewSwitch<T extends string>({
  options,
  value,
  onChange,
  compact = false,
}: {
  // `marked` adds a small dot: there's something in that view.
  options: { label: string; value: T; marked?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  // Smaller, for a second switch under a first one.
  compact?: boolean;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.track} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            hitSlop={{ top: 6, bottom: 6 }}
            style={[styles.option, compact && styles.optionCompact, selected && styles.optionSelected]}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.marked ? `${option.label}, has content` : option.label}
          >
            <Text style={[styles.text, compact && styles.textCompact, selected && styles.textSelected]}>
              {option.label}
            </Text>
            {option.marked && <View style={[styles.mark, selected && styles.markSelected]} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  track: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    padding: 3,
  },
  option: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
  },
  optionCompact: {
    paddingVertical: 5,
  },
  optionSelected: {
    backgroundColor: colors.accent,
  },
  text: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  textCompact: {
    fontSize: type.caption,
  },
  textSelected: {
    color: colors.onSurfaceInverse,
  },
  mark: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  markSelected: {
    backgroundColor: colors.onSurfaceInverse,
  },
});
