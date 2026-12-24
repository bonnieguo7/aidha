import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fetchSavedPlaces, SAVED_PLACE_LABELS, type SavedPlaceName, type SavedPlaces } from "../lib/savedPlaces";
import { colors, radius, type } from "../lib/theme";
import SavedPlaceSearch from "./SavedPlaceSearch";

const ROWS: { name: SavedPlaceName; icon: keyof typeof Ionicons.glyphMap }[] = [
  { name: "home", icon: "home-outline" },
  { name: "work", icon: "briefcase-outline" },
];

// Profile's Home and Work, so "when I get to work" means something.
export default function SavedPlacesCard() {
  const [places, setPlaces] = useState<SavedPlaces | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [editing, setEditing] = useState<SavedPlaceName | null>(null);

  const load = useCallback(() => {
    fetchSavedPlaces()
      .catch(() => null)
      .then((next) => {
        setPlaces(next);
        setIsLoaded(true);
      });
  }, []);
  useFocusEffect(load);

  const missing = !isLoaded ? "Loading…" : places ? "Not set - tap to add" : "Couldn't load";

  return (
    <View style={styles.card}>
      <Text style={styles.subtitle}>
        So Aidha knows where you mean when you say "home" or "work".
      </Text>
      {ROWS.map(({ name, icon }) => (
        <Pressable
          key={name}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          onPress={() => (places ? setEditing(name) : load())}
          accessibilityRole="button"
        >
          <Ionicons name={icon} size={18} color={colors.textSecondary} />
          <View style={styles.flex}>
            <Text style={styles.title}>{SAVED_PLACE_LABELS[name]}</Text>
            <Text style={styles.address} numberOfLines={2}>
              {places?.[name]?.address ?? missing}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ))}
      {editing && (
        <SavedPlaceSearch
          name={editing}
          places={places}
          onDone={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  subtitle: {
    fontSize: type.caption,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 44,
    marginTop: 12,
  },
  pressed: {
    opacity: 0.6,
  },
  flex: {
    flex: 1,
  },
  title: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  address: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
