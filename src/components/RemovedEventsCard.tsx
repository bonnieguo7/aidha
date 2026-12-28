import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { fetchHiddenEvents, restoreHiddenEvent, type RemovedEvent } from "../lib/hiddenEvents";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// Calendar events removed from Aidha, to bring any of them back. Only there
// once something has been removed.
export default function RemovedEventsCard() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [events, setEvents] = useState<RemovedEvent[]>([]);
  const [isOpen, setIsOpen] = useState(false);

  const load = useCallback(async () => setEvents(await fetchHiddenEvents()), []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function restore(id: string) {
    const error = await restoreHiddenEvent(id);
    if (error) Alert.alert("Couldn't bring it back", error);
    load();
  }

  if (events.length === 0) return null;

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.header}
        onPress={() => setIsOpen((open) => !open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <Text style={styles.label}>Removed events ({events.length})</Text>
        <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={16} color={colors.textMuted} />
      </Pressable>
      {isOpen &&
        events.map((event) => (
          <View key={event.id} style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.title}>{event.title}</Text>
              <Text style={styles.when}>
                {event.whole_series
                  ? "Every repeat"
                  : new Date(event.starts_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
              </Text>
            </View>
            <Pressable
              onPress={() => restore(event.id)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Restore ${event.title}`}
            >
              <Text style={styles.restore}>Restore</Text>
            </Pressable>
          </View>
        ))}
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
    marginTop: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
  },
  label: {
    flex: 1,
    fontSize: type.body,
    fontWeight: "500",
    color: colors.textPrimary,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
  },
  flex: {
    flex: 1,
  },
  title: {
    fontSize: type.body,
    color: colors.textPrimary,
  },
  when: {
    fontSize: type.caption,
    color: colors.textMuted,
  },
  restore: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
});
