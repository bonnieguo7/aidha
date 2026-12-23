import { StyleSheet, Text, View } from "react-native";
import ExternalEventRow from "./ExternalEventRow";
import type { ExternalEvent } from "../lib/externalEvents";
import { colors, radius, type } from "../lib/theme";

// Today's list: what's still ahead today in the phone's calendars. Renders
// nothing when there's nothing (or calendars aren't connected).
export default function TodayCalendarSection({ events, day }: { events: ExternalEvent[]; day: Date }) {
  if (events.length === 0) return null;
  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={styles.dot} />
        <Text style={styles.label}>From your calendar</Text>
      </View>
      {events.map((event) => (
        <ExternalEventRow key={event.id} event={event} day={day} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.textSecondary,
  },
  label: {
    fontSize: type.caption,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
});
