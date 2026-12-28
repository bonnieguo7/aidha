import { Ionicons } from "@expo/vector-icons";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import CompleteCircle from "./CompleteCircle";
import EventIcon from "./EventIcon";
import { timeLabel, tripDay, tripLabel, type ExternalEvent } from "../lib/externalEvents";
import { removeEventFromAidha } from "../lib/hiddenEvents";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import { useCompleteAnimation } from "../lib/useCompleteAnimation";
import { useOpenCalendarEvent } from "../lib/useOpenCalendarEvent";
import type { TaskRow } from "../types/task";

// A task or event in the Tasks list and the Archive: a circle to tick for a
// task, a calendar icon for an event.
export function TaskAgendaRow({
  task,
  meta,
  detail = null,
  isUrgent = false,
  isOver = false,
  compact = false,
  isFirst,
  onOpen,
  onToggle,
  onDelete,
}: {
  task: TaskRow;
  // On the right: when it's due, or was finished.
  meta: string | null;
  detail?: string | null;
  isUrgent?: boolean;
  // An event that has already happened: muted, but still readable.
  isOver?: boolean;
  // Just the title and time, to fit more on the screen.
  compact?: boolean;
  isFirst: boolean;
  onOpen: () => void;
  // Resolves to false if it couldn't be saved.
  onToggle: () => Promise<boolean>;
  onDelete: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { animatedStyle, playComplete, isCompleting } = useCompleteAnimation();
  return (
    <Animated.View style={[styles.row, !isFirst && styles.divider, animatedStyle]}>
      {task.type === "task" ? (
        <CompleteCircle
          title={task.title}
          done={task.is_completed !== isCompleting}
          onPress={() => playComplete(onToggle)}
        />
      ) : (
        <EventIcon title={task.title} isOver={isOver} />
      )}
      {/* Deleting lives on the details screen; pressing and holding is the shortcut. */}
      <Pressable
        style={({ pressed }) => [styles.body, compact && styles.bodyCompact, pressed && styles.pressed]}
        onPress={onOpen}
        onLongPress={onDelete}
        accessibilityRole="button"
        accessibilityValue={isOver ? { text: "Over" } : undefined}
        accessibilityActions={[{ name: "delete", label: "Delete" }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "delete") onDelete();
        }}
      >
        <View style={styles.main}>
          <Text
            style={[
              styles.title,
              task.is_completed && task.type === "task" && styles.titleDone,
              isOver && styles.titleOver,
            ]}
          >
            {task.title}
          </Text>
          {detail && !compact && <Text style={[styles.detail, isOver && styles.over]}>{detail}</Text>}
          {task.location_raw_text && !compact && (
            // Not a link: tapping it opens the item, whose page has the Maps button.
            <View style={styles.location}>
              <Ionicons name="location-outline" size={12} color={isOver ? colors.textMuted : colors.textSecondary} />
              <Text style={[styles.locationText, isOver && styles.over]} numberOfLines={1}>
                {task.location_raw_text}
              </Text>
            </View>
          )}
        </View>
        {meta && <Text style={[styles.meta, isUrgent && styles.urgent, isOver && styles.over]}>{meta}</Text>}
      </Pressable>
    </Animated.View>
  );
}

// An event from a connected calendar. Aidha only reads those, so there's nothing
// to tick; pressing and holding removes it from Aidha alone. The calendar's name
// is the only sign of where it's from.
export function ExternalAgendaRow({
  event,
  day,
  isFirst,
  fullTime = false,
  isOver = false,
  compact = false,
}: {
  event: ExternalEvent;
  day: Date;
  isFirst: boolean;
  // Start and end under the title, rather than the start on the right.
  fullTime?: boolean;
  isOver?: boolean;
  compact?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const openEvent = useOpenCalendarEvent();
  const time = timeLabel(event, day);
  const about = [event.location, event.calendarTitle].filter(Boolean).join(" · ");
  // An event over several days says which one this is. The start or end time is
  // already on the right unless the row shows the full time.
  const trip = tripDay(event, day);
  const details = [fullTime ? (tripLabel(event, day) ?? time) : trip, about].filter(Boolean).join(" · ");
  // A compact row has no second line, so the day goes on the right.
  const meta = compact && trip ? trip : time.split(" - ")[0];
  return (
    <Pressable
      onPress={() => openEvent(event)}
      onLongPress={() => removeEventFromAidha(event)}
      style={({ pressed }) => [styles.row, !isFirst && styles.divider, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityActions={[{ name: "delete", label: "Remove from Aidha" }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "delete") removeEventFromAidha(event);
      }}
      accessibilityLabel={`${event.title}, ${tripLabel(event, day) ?? time}, ${about}, from your calendar`}
      accessibilityValue={isOver ? { text: "Over" } : undefined}
    >
      <EventIcon title={event.title} calendarTitle={event.calendarTitle} isOver={isOver} />
      <View style={[styles.body, compact && styles.bodyCompact]}>
        <View style={styles.main}>
          <Text style={[styles.title, isOver && styles.titleOver]} numberOfLines={2}>
            {event.title}
          </Text>
          {!compact && (
            <Text style={[styles.detail, isOver && styles.over]} numberOfLines={1}>
              {details}
            </Text>
          )}
        </View>
        {!fullTime && <Text style={[styles.meta, isOver && styles.over]}>{meta}</Text>}
      </View>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 10,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  body: {
    flex: 1,
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
  },
  bodyCompact: {
    minHeight: 44,
    paddingVertical: 6,
  },
  pressed: {
    opacity: 0.6,
  },
  main: {
    flex: 1,
  },
  title: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  titleDone: {
    color: colors.textMuted,
    textDecorationLine: "line-through",
  },
  titleOver: {
    color: colors.textMuted,
    fontWeight: "400",
  },
  over: {
    color: colors.textMuted,
  },
  detail: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 1,
  },
  location: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 1,
  },
  locationText: {
    flexShrink: 1,
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  meta: {
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  urgent: {
    color: colors.warning,
    fontWeight: "600",
  },
});
