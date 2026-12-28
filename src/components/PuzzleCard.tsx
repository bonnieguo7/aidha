import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../lib/AuthContext";
import { cityFor, levelFor, LEVELS, monthKey, readSettings, type Level } from "../lib/puzzle";
import { savePuzzleSettings } from "../lib/puzzleData";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// The monthly puzzle on Profile: how hard it is, and the way into the passport.
export default function PuzzleCard({ onOpen }: { onOpen: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { session } = useAuth();
  const settings = readSettings(session?.user.user_metadata);
  const month = monthKey(new Date());
  // Shown at once, while it saves.
  const [picked, setPicked] = useState<Level | null>(null);
  const level = picked ?? levelFor(settings, month);

  async function choose(next: Level) {
    if (next === level) return;
    setPicked(next);
    const error = await savePuzzleSettings({ ...settings, levels: { ...settings.levels, [month]: next } });
    if (error) Alert.alert("Couldn't save the difficulty", error);
    setPicked(null);
  }

  return (
    <View style={styles.card}>
      <Text style={styles.label}>Difficulty</Text>
      <View style={styles.levels}>
        {LEVELS.map(({ id, label, side }) => (
          <Pressable
            key={id}
            onPress={() => choose(id)}
            style={[styles.level, level === id && styles.levelOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: level === id }}
            accessibilityLabel={`${label}, ${side * side} pieces`}
          >
            <Text style={[styles.levelName, level === id && styles.levelTextOn]}>{label}</Text>
            <Text style={[styles.levelPieces, level === id && styles.levelTextOn]}>{side * side} pieces</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.note}>Applies to this month's puzzle and the ones after.</Text>

      <Pressable
        onPress={onOpen}
        style={({ pressed }) => [styles.open, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Ionicons name="extension-puzzle-outline" size={18} color={colors.accent} />
        <Text style={styles.openText}>{cityFor(month).name} and your passport</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.accent} />
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  label: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: 10,
  },
  levels: {
    flexDirection: "row",
    gap: 8,
  },
  level: {
    flex: 1,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
  },
  levelOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  levelName: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  levelPieces: {
    fontSize: type.micro,
    color: colors.textSecondary,
    marginTop: 2,
  },
  levelTextOn: {
    color: colors.accentDark,
  },
  note: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 8,
  },
  open: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  openText: {
    flex: 1,
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
  pressed: {
    opacity: 0.6,
  },
});
