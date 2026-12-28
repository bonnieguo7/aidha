import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  fetchSavedPlaces,
  findSavedPlace,
  HOME,
  MAX_PLACE_NAME_LENGTH,
  placeNameFrom,
  savedPlaceLabel,
  WORK,
  type SavedPlace,
} from "../lib/savedPlaces";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import SavedPlaceSearch from "./SavedPlaceSearch";

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = { [HOME]: "home-outline", [WORK]: "briefcase-outline" };

// Profile's saved places, so "when I get to work" or "the gym" means something.
// Home and Work are always listed.
export default function SavedPlacesCard() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [places, setPlaces] = useState<SavedPlace[] | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  // The name being typed for a new place; null when not adding one.
  const [draft, setDraft] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchSavedPlaces()
      .catch(() => null)
      .then((next) => {
        setPlaces(next);
        setIsLoaded(true);
      });
  }, []);
  useFocusEffect(load);

  function nameNewPlace() {
    if (!places || !draft?.trim()) return;
    const name = placeNameFrom(draft);
    const existing = findSavedPlace(name, places);
    if (existing) {
      Alert.alert(`You already have ${savedPlaceLabel(existing.name)}`, "Tap it in the list to change where it is.");
      return;
    }
    setDraft(null);
    setEditing(name);
  }

  const missing = !isLoaded ? "Loading…" : places ? "Not set - tap to add" : "Couldn't load - tap to try again";
  const others = (places ?? []).filter((p) => p.name !== HOME && p.name !== WORK);
  const addressOf = (name: string) => places?.find((p) => p.name === name)?.address;

  return (
    <View style={styles.card}>
      <Text style={styles.subtitle}>So Aidha knows where you mean when you say "work" or "the gym".</Text>
      {[HOME, WORK, ...others.map((p) => p.name)].map((name) => (
        <Pressable
          key={name}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          onPress={() => (places ? setEditing(name) : load())}
          accessibilityRole="button"
        >
          <Ionicons name={ICONS[name] ?? "bookmark-outline"} size={18} color={colors.textSecondary} />
          <View style={styles.flex}>
            <Text style={styles.title}>{savedPlaceLabel(name)}</Text>
            <Text style={styles.address} numberOfLines={2}>
              {addressOf(name) ?? missing}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ))}

      {places && draft === null && (
        <Pressable
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          onPress={() => setDraft("")}
          accessibilityRole="button"
        >
          <Ionicons name="add" size={18} color={colors.accent} />
          <Text style={styles.add}>Add a place</Text>
        </Pressable>
      )}
      {draft !== null && (
        <View style={styles.row}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={nameNewPlace}
            placeholder="Name it, like Gym or Mom's"
            placeholderTextColor={colors.textMuted}
            maxLength={MAX_PLACE_NAME_LENGTH}
            returnKeyType="next"
            submitBehavior="submit"
            autoFocus
            accessibilityLabel="Name of the new place"
          />
          <Pressable onPress={() => setDraft(null)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
          <Pressable onPress={nameNewPlace} disabled={!draft.trim()} hitSlop={8} accessibilityRole="button">
            <Text style={[styles.add, !draft.trim() && styles.pressed]}>Next</Text>
          </Pressable>
        </View>
      )}

      {editing && (
        <SavedPlaceSearch
          name={editing}
          address={addressOf(editing)}
          onDone={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </View>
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
  add: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
  cancel: {
    fontSize: type.body,
    color: colors.textSecondary,
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: type.body,
    color: colors.textPrimary,
  },
  address: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
