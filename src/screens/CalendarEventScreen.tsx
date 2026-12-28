import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import NotesPage from "../components/NotesPage";
import SwipePages from "../components/SwipePages";
import { openExternalEvent } from "../lib/deviceCalendar";
import { fetchEventNotes, saveEventNotes } from "../lib/eventNotes";
import { linkKey, rangeLabels } from "../lib/externalEvents";
import { askToRemove, hiddenEntry, hideEvent } from "../lib/hiddenEvents";
import { openInMaps } from "../lib/maps";
import { tidyNotes } from "../lib/notes";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { TasksStackParamList } from "../navigation/types";
import SkyScreen from "../components/SkyScreen";
import { useSky } from "../lib/SkyContext";
import { skyChip } from "../lib/sky";

type Props = NativeStackScreenProps<TasksStackParamList, "CalendarEvent">;

// A calendar event that runs over several days. Its details can only be changed
// in the calendar, where Aidha picks them up; its notes are Aidha's own.
export default function CalendarEventScreen({ route, navigation }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { event } = route.params;
  const { from, to } = rangeLabels(event);
  const { sky } = useSky();
  const calendarApp = event.source === "google" ? "Google Calendar" : "Calendar";

  const key = linkKey(event);
  const [notes, setNotes] = useState("");
  // Until they're read, typing could overwrite notes that are already there.
  const [isLoaded, setIsLoaded] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const saved = useRef("");

  useEffect(() => {
    fetchEventNotes(key).then((result) => {
      if (result.error) {
        setNotesError("Couldn't load notes. Go back and try again.");
        return;
      }
      saved.current = result.notes;
      setNotes(result.notes);
      setIsLoaded(true);
    });
  }, [key]);

  async function commitNotes(value = notes) {
    const next = tidyNotes(value);
    if (!isLoaded || next === saved.current) return;
    const previous = saved.current;
    saved.current = next;
    const error = await saveEventNotes(key, next);
    if (error) {
      saved.current = previous;
      Alert.alert("Couldn't save your notes", error);
    }
  }

  // Leaving the screen while still typing saves what was typed.
  const commit = useRef(commitNotes);
  commit.current = commitNotes;
  useEffect(() => navigation.addListener("beforeRemove", () => void commit.current()), [navigation]);

  async function remove() {
    const choice = await askToRemove(event.title, event.recurring);
    if (!choice) return;
    const error = await hideEvent(hiddenEntry(event, choice));
    if (error) Alert.alert("Couldn't remove it", error);
    else navigation.goBack();
  }

  return (
    <SkyScreen>
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <SwipePages
        pages={[
          {
            key: "details",
            label: "Details",
            content: (
                <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
                  <Text style={[styles.title, { color: sky.ink }]} selectable>
                    {event.title}
                  </Text>
                  <Text style={[styles.source, { color: sky.muted }]}>
                    From your {event.source === "google" ? "Google " : ""}calendar · {event.calendarTitle}
                  </Text>

                  <View style={styles.card}>
                    <View style={styles.row}>
                      <Text style={styles.label}>Starts</Text>
                      <Text style={styles.value}>{from}</Text>
                    </View>
                    <View style={[styles.row, styles.divider]}>
                      <Text style={styles.label}>Ends</Text>
                      <Text style={styles.value}>{to}</Text>
                    </View>
                    {event.location && (
                      <Pressable
                        style={({ pressed }) => [styles.row, styles.divider, pressed && styles.pressed]}
                        onPress={() => openInMaps(event.location!)}
                        accessibilityRole="link"
                        accessibilityLabel={`${event.location}, open in Maps`}
                      >
                        <Ionicons name="location-outline" size={16} color={colors.accent} />
                        <Text style={styles.location}>{event.location}</Text>
                      </Pressable>
                    )}
                  </View>

                  <Pressable
                    style={({ pressed }) => [styles.button, pressed && styles.pressed]}
                    onPress={() => openExternalEvent(event)}
                    accessibilityRole="button"
                  >
                    <Text style={styles.buttonText}>Open in {calendarApp}</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
                    onPress={remove}
                    accessibilityRole="button"
                  >
                    <Text style={styles.removeText}>Remove from Aidha</Text>
                  </Pressable>
                </ScrollView>
            ),
          },
          {
            key: "notes",
            label: "Notes",
            marked: Boolean(notes.trim()),
            content: (
              <View style={styles.screen}>
                {notesError && <Text style={styles.error}>{notesError}</Text>}
                <NotesPage
                  value={notes}
                  onChange={setNotes}
                  onCommit={commitNotes}
                  editable={isLoaded}
                  about={{ title: event.title, startsAt: event.start }}
                />
              </View>
            ),
          },
        ]}
      />
    </KeyboardAvoidingView>
    </SkyScreen>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 16,
  },
  title: {
    fontSize: type.heading,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  source: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: 16,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 13,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  label: {
    flex: 1,
    fontSize: type.body,
    color: colors.textSecondary,
  },
  value: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  location: {
    flex: 1,
    fontSize: type.body,
    color: colors.accent,
  },
  button: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: 13,
    marginTop: 20,
  },
  buttonText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.onSurfaceInverse,
  },
  remove: {
    alignSelf: "center",
    paddingVertical: 11,
    paddingHorizontal: 22,
    marginTop: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
  },
  removeText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.danger,
  },
  pressed: {
    opacity: 0.6,
  },
  error: {
    ...skyChip(colors),
    fontSize: type.caption,
    color: colors.danger,
    marginHorizontal: 16,
    marginTop: 10,
  },
});
