import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { AppState, Linking, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { arrivalMessage, arrivalStatus } from "../lib/arrivalStatus";
import { isWatchingFor, syncArrivals } from "../lib/arrivals";
import { geofencesAvailable, hasAlwaysAccess, requestAlwaysAccess } from "../lib/geofences";
import { fetchSavedPlaces, savedPlaceLabel, type SavedPlace } from "../lib/savedPlaces";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { PlaceType } from "../types/task";
import SavedPlaceSearch from "./SavedPlaceSearch";

// The "Remind me when I get there" switch for something with a location, and
// whatever still needs sorting out for it to work.
export default function ArrivalReminder({
  taskId,
  isOn,
  onChange,
  text,
  placeType,
  remindedAt,
  onChoosePlace,
}: {
  // Absent before it's saved.
  taskId?: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  // The location as saved.
  text: string;
  placeType: PlaceType | null;
  remindedAt?: string | null;
  // Opens the location search.
  onChoosePlace: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [loaded, setLoaded] = useState<{ places: SavedPlace[] | null; hasAccess: boolean } | null>(null);
  const [isWatching, setIsWatching] = useState<boolean | null>(null);
  const [settingPlace, setSettingPlace] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [places, hasAccess] = await Promise.all([
      fetchSavedPlaces().catch(() => null),
      geofencesAvailable ? hasAlwaysAccess().catch(() => false) : false,
    ]);
    setLoaded({ places, hasAccess });
    if (!taskId || !isOn) return;
    await syncArrivals();
    setIsWatching(await isWatchingFor(taskId));
    // `text` because a new place has to be found again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId, isOn, text]);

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

  async function allowAccess() {
    if (await requestAlwaysAccess().catch(() => false)) syncArrivals();
    // iOS only asks once; after that it's up to Settings.
    else Linking.openSettings();
    load();
  }

  if (!loaded || (!geofencesAvailable && !isOn)) return null;

  const status = arrivalStatus({
    isOn,
    isAvailable: geofencesAvailable,
    text,
    placeType,
    remindedAt,
    isWatching: taskId ? isWatching : undefined,
    ...loaded,
  });
  const fix =
    status.kind === "setPlace"
      ? { label: `Set ${savedPlaceLabel(status.name)}`, onPress: () => setSettingPlace(status.name) }
      : status.kind === "notSetUp"
        ? { label: "Choose a place", onPress: onChoosePlace }
        : status.kind === "needsAccess"
          ? { label: "Allow location", onPress: allowAccess }
          : null;

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <Ionicons name="notifications-outline" size={16} color={colors.textSecondary} />
        <Text style={styles.title}>Remind me when I get there</Text>
        <Switch
          value={isOn}
          onValueChange={onChange}
          trackColor={{ true: colors.accent }}
          accessibilityLabel="Remind me when I get there"
        />
      </View>
      <Text style={styles.message}>{arrivalMessage(status)}</Text>
      {fix && (
        <Pressable style={styles.button} onPress={fix.onPress} accessibilityRole="button">
          <Text style={styles.buttonText}>{fix.label}</Text>
        </Pressable>
      )}
      {settingPlace && (
        <SavedPlaceSearch
          name={settingPlace}
          onDone={() => {
            setSettingPlace(null);
            load();
          }}
        />
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: {
    padding: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  title: {
    flex: 1,
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  message: {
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
    marginTop: 10,
  },
  buttonText: {
    color: colors.onSurfaceInverse,
    fontSize: type.body,
    fontWeight: "600",
  },
});
