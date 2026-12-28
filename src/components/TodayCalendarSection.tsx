import { StyleSheet, Text, View } from "react-native";
import { ExternalAgendaRow } from "./AgendaRow";
import type { ExternalEvent } from "../lib/externalEvents";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// Today's list: what's still ahead today in the phone's calendars. Renders
// nothing when there's nothing (or calendars aren't connected).
export default function TodayCalendarSection({
  events,
  day,
  labelColor,
}: {
  events: ExternalEvent[];
  day: Date;
  labelColor?: string;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  if (events.length === 0) return null;
  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={styles.dot} />
        <Text style={[styles.label, { color: labelColor ?? colors.textSecondary }]}>From your calendar</Text>
      </View>
      <View style={styles.card}>
        {events.map((event, i) => (
          <ExternalAgendaRow key={event.id} event={event} day={day} isFirst={i === 0} fullTime />
        ))}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    overflow: "hidden",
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
