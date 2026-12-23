import { Ionicons } from "@expo/vector-icons";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import CompleteCircle from "./CompleteCircle";
import EventIcon from "./EventIcon";
import { openInMaps } from "../lib/maps";
import { timeLabel, type ExternalEvent } from "../lib/externalEvents";
import { colors, radius, type } from "../lib/theme";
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
  isFirst: boolean;
  onOpen: () => void;
  // Resolves to false if it couldn't be saved.
  onToggle: () => Promise<boolean>;
  onDelete: () => void;
}) {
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
        <EventIcon title={task.title} />
      )}
      {/* Deleting lives on the details screen; pressing and holding is the shortcut. */}
      <Pressable
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}
        onPress={onOpen}
        onLongPress={onDelete}
        accessibilityRole="button"
        accessibilityActions={[{ name: "delete", label: "Delete" }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "delete") onDelete();
        }}
      >
        <View style={styles.main}>
          <Text style={[styles.title, task.is_completed && task.type === "task" && styles.titleDone]}>{task.title}</Text>
          {detail && <Text style={styles.detail}>{detail}</Text>}
          {task.location_raw_text && (
            <Pressable
              onPress={() => openInMaps(task.resolved_address ?? task.location_raw_text!)}
              hitSlop={6}
              style={styles.location}
              accessibilityRole="button"
              accessibilityHint="Opens Maps"
            >
              <Ionicons name="navigate-outline" size={12} color={colors.accent} />
              <Text style={styles.locationText} numberOfLines={1}>
                {task.location_raw_text}
              </Text>
            </Pressable>
          )}
        </View>
        {meta && <Text style={[styles.meta, isUrgent && styles.urgent]}>{meta}</Text>}
      </Pressable>
    </Animated.View>
  );
}

// An event from a connected calendar. Aidha only reads those, so there's nothing
// to tick or delete. The calendar's name is the only sign of where it's from.
export function ExternalAgendaRow({
  event,
  day,
  isFirst,
  fullTime = false,
}: {
  event: ExternalEvent;
  day: Date;
  isFirst: boolean;
  // Start and end under the title, rather than the start on the right.
  fullTime?: boolean;
}) {
  const openEvent = useOpenCalendarEvent();
  const time = timeLabel(event, day);
  const about = [event.location, event.calendarTitle].filter(Boolean).join(" · ");
  const details = fullTime ? `${time} · ${about}` : about;
  return (
    <Pressable
      onPress={() => openEvent(event)}
      style={({ pressed }) => [styles.row, !isFirst && styles.divider, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${time}, ${about}, from your calendar`}
    >
      <EventIcon title={event.title} calendarTitle={event.calendarTitle} />
      <View style={styles.body}>
        <View style={styles.main}>
          <Text style={styles.title} numberOfLines={2}>
            {event.title}
          </Text>
          <Text style={styles.detail} numberOfLines={1}>
            {details}
          </Text>
        </View>
        {!fullTime && <Text style={styles.meta}>{time.split(" - ")[0]}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
    color: colors.accent,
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
