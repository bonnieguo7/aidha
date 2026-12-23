import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { timeLabel, type ExternalEvent } from "../lib/externalEvents";
import { colors, radius, type } from "../lib/theme";
import { useOpenCalendarEvent } from "../lib/useOpenCalendarEvent";

// An event from a connected calendar. It has no checkbox or delete - Aidha only
// reads calendars - and tapping opens it in the edit screen.
export default function ExternalEventRow({ event, day }: { event: ExternalEvent; day: Date }) {
  const openEvent = useOpenCalendarEvent();
  const details = [timeLabel(event, day), event.location].filter(Boolean).join(" · ");
  return (
    <Pressable
      onPress={() => openEvent(event)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${details}, from your ${event.calendarTitle} calendar`}
    >
      <View style={[styles.bar, { backgroundColor: event.color ?? colors.textMuted }]} />
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {event.title}
        </Text>
        <Text style={styles.details} numberOfLines={1}>
          {details}
        </Text>
        <View style={styles.source}>
          <Ionicons name="calendar-outline" size={11} color={colors.textMuted} />
          <Text style={styles.sourceText} numberOfLines={1}>
            {event.calendarTitle}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    marginBottom: 8,
  },
  pressed: {
    opacity: 0.6,
  },
  bar: {
    width: 5,
  },
  body: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  title: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  details: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  source: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  sourceText: {
    fontSize: type.caption,
    color: colors.textMuted,
  },
});
