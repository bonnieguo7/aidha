import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import {
  AppState,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { disableFence, enableFence, getFenceStatus, type FenceStatus } from "../lib/departureFence";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

const SUBTITLE: Record<Exclude<FenceStatus, "unavailable">, string> = {
  off: "Recalculate when you move, even while Aidha is closed. Needs Always location access.",
  blocked: "Aidha needs Always location access for this. In Settings, tap Location, then Always.",
  on: "Recalculated when you move about 500 m or more, even while Aidha is closed.",
};

// Profile's switch for updating "leaving by" times in the background. Shows
// nothing, heading included, where the app can't do it.
export default function FreshDeparturesCard({ titleStyle }: { titleStyle: StyleProp<TextStyle> }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [status, setStatus] = useState<FenceStatus | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(() => {
    getFenceStatus().then(setStatus, () => setStatus("unavailable"));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      // Coming back from Settings.
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") load();
      });
      return () => subscription.remove();
    }, [load])
  );

  async function toggle(on: boolean) {
    setIsBusy(true);
    try {
      if (on) await enableFence();
      else await disableFence();
    } catch (err) {
      console.error("FreshDeparturesCard: couldn't change the setting", err);
    }
    setIsBusy(false);
    load();
  }

  if (status === null || status === "unavailable") return null;

  return (
    <>
      <Text style={titleStyle}>Leave-by times</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.title}>Update when I move</Text>
          <Switch
            value={status !== "off"}
            onValueChange={toggle}
            disabled={isBusy}
            trackColor={{ true: colors.accent }}
            accessibilityLabel="Update leave-by times when I move"
          />
        </View>
        <Text style={styles.subtitle}>{SUBTITLE[status]}</Text>
        {status === "blocked" && (
          <Pressable style={styles.button} onPress={() => Linking.openSettings()} accessibilityRole="button">
            <Text style={styles.buttonText}>Open Settings</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  title: {
    flex: 1,
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: type.caption,
    lineHeight: 18,
    color: colors.textSecondary,
    marginTop: 4,
  },
  button: {
    alignSelf: "flex-start",
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 12,
  },
  buttonText: {
    color: colors.onSurfaceInverse,
    fontSize: type.body,
    fontWeight: "600",
  },
});
