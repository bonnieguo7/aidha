import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { Coords } from "../lib/geocoding";
import { getCurrentUserLocation } from "../lib/locationPermission";
import { isSearchable, matchingRecent, toPlaceRows, type LocationChoice, type PlaceRow } from "../lib/locationSearch";
import { searchPlaces } from "../lib/placeSuggestions";
import { fetchRecentLocations } from "../lib/recentLocations";
import { fetchSavedPlaces, findSavedPlace, savedPlaceLabel, type SavedPlace } from "../lib/savedPlaces";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// Long enough that a lookup isn't made for every letter.
const SEARCH_DELAY_MS = 350;

type Results = { query: string; rows: PlaceRow[]; failed: boolean };

// The screen for saying where something is: search for a real place or address,
// pick a usual one, or keep your own words. Mount it to open it.
export default function LocationSearch({
  initial,
  onPick,
  onClose,
  title = "Location",
  showSavedPlaces = true,
}: {
  // The current location, or "".
  initial: string;
  // Null removes the location.
  onPick: (choice: LocationChoice | null) => void;
  onClose: () => void;
  title?: string;
  // Whether to offer the user's own places ("Work", "Gym").
  showSavedPlaces?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [query, setQuery] = useState(initial);
  const [results, setResults] = useState<Results>({ query: "", rows: [], failed: false });
  const [recent, setRecent] = useState<string[]>([]);
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  // undefined while being found; null if it isn't available.
  const [near, setNear] = useState<Coords | null | undefined>(undefined);
  const latest = useRef(0);

  useEffect(() => {
    getCurrentUserLocation().then(setNear);
    fetchRecentLocations()
      .then(setRecent)
      .catch(() => {});
    if (showSavedPlaces) {
      fetchSavedPlaces()
        .then((places) => setSaved(places ?? []))
        .catch(() => {});
    }
  }, [showSavedPlaces]);

  const typed = query.trim();
  const searching = isSearchable(typed);

  useEffect(() => {
    const id = ++latest.current;
    if (!searching || !near) return;
    const timer = setTimeout(async () => {
      const places = await searchPlaces(typed, near);
      // A newer search has started since.
      if (id === latest.current) setResults({ query: typed, rows: toPlaceRows(places ?? []), failed: places === null });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed, searching, near]);

  const isLoading = searching && (near === undefined || (near !== null && results.query !== typed));
  const own = matchingRecent(typed, saved.map((p) => savedPlaceLabel(p.name)), initial);
  const usual = matchingRecent(typed, recent, initial).filter((place) => !findSavedPlace(place, saved));

  function pick(choice: LocationChoice | null) {
    Keyboard.dismiss();
    onPick(choice);
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" style={styles.headerSide}>
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <View style={styles.headerSide} />
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="location" size={18} color={colors.accent} />
          <TextInput
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            placeholder="Search for a place or address"
            placeholderTextColor={colors.textMuted}
            autoFocus
            selectTextOnFocus
            autoCorrect={false}
            // Lets the iPhone offer saved addresses above the keyboard.
            textContentType="fullStreetAddress"
            autoComplete="street-address"
            returnKeyType="search"
            accessibilityLabel="Search for a location"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear">
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        <ScrollView
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          {own.length > 0 && (
            <>
              <Text style={[styles.section, styles.sectionRow]}>Your places</Text>
              {own.map((name) => (
                <Option
                  key={name}
                  icon="bookmark-outline"
                  title={name}
                  detail={findSavedPlace(name, saved)?.address}
                  onPress={() => pick({ text: name, kind: "recent" })}
                />
              ))}
            </>
          )}

          {searching && (
            <>
              <View style={styles.sectionRow}>
                <Text style={styles.section}>Places</Text>
                {isLoading && <ActivityIndicator size="small" color={colors.textSecondary} />}
              </View>
              {near === null ? (
                <Text style={styles.hint}>Turn on location access for Aidha in Settings to search for places.</Text>
              ) : results.failed && !isLoading ? (
                <Text style={styles.hint}>Couldn't search just now. You can still use what you typed.</Text>
              ) : results.rows.length === 0 && !isLoading ? (
                <Text style={styles.hint}>No places found.</Text>
              ) : (
                <>
                  {results.rows.map((row) => (
                    <Option
                      key={row.label}
                      icon="location-outline"
                      title={row.name}
                      detail={row.detail}
                      onPress={() => pick({ text: row.label, kind: "place" })}
                    />
                  ))}
                  {results.rows.length > 0 && <Text style={styles.credit}>Results from Google</Text>}
                </>
              )}
            </>
          )}

          {usual.length > 0 && (
            <>
              <Text style={[styles.section, styles.sectionRow]}>Recent</Text>
              {usual.map((place) => (
                <Option key={place} icon="time-outline" title={place} onPress={() => pick({ text: place, kind: "recent" })} />
              ))}
            </>
          )}

          {typed.length > 0 && typed !== initial && (
            <Option icon="create-outline" title={`Use "${typed}"`} detail="Just as typed" onPress={() => pick({ text: typed, kind: "typed" })} />
          )}
          {initial.length > 0 && <Option icon="trash-outline" title="Remove location" onPress={() => pick(null)} />}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Option({
  icon,
  title,
  detail,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.option, pressed && styles.pressed]} accessibilityRole="button">
      <Ionicons name={icon} size={18} color={colors.textSecondary} />
      <View style={styles.flex}>
        <Text style={styles.optionTitle} numberOfLines={2}>
          {title}
        </Text>
        {!!detail && (
          <Text style={styles.optionDetail} numberOfLines={2}>
            {detail}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  headerSide: {
    width: 64,
  },
  cancel: {
    fontSize: type.body,
    color: colors.accent,
  },
  title: {
    flex: 1,
    textAlign: "center",
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    fontSize: type.large,
    color: colors.textPrimary,
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 18,
    marginBottom: 4,
  },
  section: {
    fontSize: type.caption,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: colors.textMuted,
  },
  hint: {
    fontSize: type.body,
    color: colors.textSecondary,
    paddingVertical: 8,
  },
  credit: {
    fontSize: type.caption,
    color: colors.textMuted,
    textAlign: "right",
    marginTop: 4,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: {
    opacity: 0.6,
  },
  flex: {
    flex: 1,
  },
  optionTitle: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  optionDetail: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
