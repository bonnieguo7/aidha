import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { dayKey } from "../lib/habits";
import type { LocationChoice } from "../lib/locationSearch";
import {
  dateParts,
  formatDay,
  moreSummary,
  taskDate,
  whenSummary,
  withDate,
  withoutDate,
  withTime,
  type GroupSummary,
} from "../lib/pendingTask";
import { effectivePriority, PRIORITY_LABELS } from "../lib/priority";
import { detailForFrequency, toggleWeekday, weeklyDays } from "../lib/recurrenceLabel";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { ParsedTask, Priority, RecurringFrequency, TaskType } from "../types/task";
import ArrivalReminder from "./ArrivalReminder";
import DatePickerField from "./DatePickerField";
import { DurationPicker, SegmentedControl, WeekdayPicker } from "./FieldEditorUI";
import LocationSearch from "./LocationSearch";
import TimePickerField from "./TimePickerField";

const NO_RECURRENCE = "none" as const;

type Group = "when" | "more";
type DayChoice = "today" | "tomorrow" | "other" | "none";

// The form for a task that hasn't been saved yet, in three groups: when, where
// and everything else. Each choice counts as soon as it's made, through
// onChange; nothing is stored until the task itself is saved.
export default function PendingTaskFields({
  task,
  onChange,
  hideTitle = false,
  onTitleFocusChange,
  onOpenGroup,
  onPlacePicked,
}: {
  task: ParsedTask;
  onChange: (updated: ParsedTask) => void;
  // The manual form has its own prominent title box.
  hideTitle?: boolean;
  onTitleFocusChange?: (isFocused: boolean) => void;
  // A group is about to unfold, which may need room on screen.
  onOpenGroup?: () => void;
  // The user settled on this location themselves, so it needn't be looked up.
  onPlacePicked?: (text: string) => void;
}) {
  const styles = useStyles(makeStyles);
  // One group at a time, so the form stays short.
  const [open, setOpen] = useState<Group | null>(null);
  const [picking, setPicking] = useState<"date" | null>(null);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  // What's in the title box, which can be empty for a moment; the task's can't.
  const [titleDraft, setTitleDraft] = useState(task.title);

  function toggle(group: Group) {
    Keyboard.dismiss();
    setPicking(null);
    if (open !== group) onOpenGroup?.();
    setOpen(open === group ? null : group);
  }

  function changeTitle(text: string) {
    setTitleDraft(text);
    if (text.trim()) onChange({ ...task, title: text.trim() });
  }

  function chooseLocation(choice: LocationChoice | null) {
    setIsSearchingLocation(false);
    if (choice) onPlacePicked?.(choice.text);
    onChange({
      ...task,
      remind_on_arrival: Boolean(choice && task.remind_on_arrival),
      location: choice
        ? {
            raw_text: choice.text,
            place_type: choice.kind === "place" ? "specific_address" : task.location?.place_type ?? "none",
          }
        : null,
    });
  }

  return (
    <View style={styles.form}>
      {!hideTitle && (
        <TextInput
          style={styles.title}
          value={titleDraft}
          onChangeText={changeTitle}
          onFocus={() => onTitleFocusChange?.(true)}
          onBlur={() => {
            onTitleFocusChange?.(false);
            if (!titleDraft.trim()) setTitleDraft(task.title);
          }}
          accessibilityLabel="Title"
          returnKeyType="done"
        />
      )}

      <SegmentedControl
        options={[
          { label: "Task", value: "task" as TaskType },
          { label: "Event", value: "event" as TaskType },
        ]}
        value={task.type}
        onChange={(next) => onChange({ ...task, type: next })}
      />

      <View style={styles.card}>
        <GroupRow
          icon="calendar-outline"
          name="When"
          summary={whenSummary(task)}
          isEmpty={!task.datetime}
          isOpen={open === "when"}
          onPress={() => toggle("when")}
        >
          <WhenEditor task={task} onChange={onChange} picking={picking} onPick={setPicking} />
        </GroupRow>

        {/* Opens its own search screen rather than unfolding. */}
        <GroupRow
          icon="location-outline"
          name="Where"
          summary={{ title: task.location?.raw_text || "Add a location", detail: "" }}
          isEmpty={!task.location}
          onPress={() => setIsSearchingLocation(true)}
        />
        {task.location && (
          <ArrivalReminder
            isOn={Boolean(task.remind_on_arrival)}
            onChange={(remind_on_arrival) => onChange({ ...task, remind_on_arrival })}
            text={task.location.raw_text}
            placeType={task.location.place_type}
            onChoosePlace={() => setIsSearchingLocation(true)}
          />
        )}

        <GroupRow
          icon="options-outline"
          name="More"
          summary={moreSummary(task)}
          isOpen={open === "more"}
          onPress={() => toggle("more")}
          isLast
        >
          <MoreEditor task={task} onChange={onChange} />
        </GroupRow>
      </View>

      {isSearchingLocation && (
        <LocationSearch
          initial={task.location?.raw_text ?? ""}
          onPick={chooseLocation}
          onClose={() => setIsSearchingLocation(false)}
        />
      )}
    </View>
  );
}

interface EditorProps {
  task: ParsedTask;
  onChange: (updated: ParsedTask) => void;
}

function WhenEditor({
  task,
  onChange,
  picking,
  onPick,
}: EditorProps & { picking: "date" | null; onPick: (picking: "date" | null) => void }) {
  const styles = useStyles(makeStyles);
  const now = new Date();
  const today = dayKey(now);
  const tomorrow = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const { date, time } = dateParts(task);
  const moment = taskDate(task);
  const chosen: DayChoice = !date ? "none" : date === today ? "today" : date === tomorrow ? "tomorrow" : "other";

  function chooseDay(choice: DayChoice) {
    if (choice === "none") {
      onPick(null);
      onChange(withoutDate(task));
    } else if (choice === "other") {
      // The calendar needs a day to start on.
      if (!date) onChange(withDate(task, today, now));
      onPick(picking === "date" ? null : "date");
    } else {
      onPick(null);
      onChange(withDate(task, choice === "today" ? today : tomorrow, now));
    }
  }

  const recurring = task.recurring;
  const detail = recurring?.interval_detail ?? null;

  function chooseRepeat(choice: RecurringFrequency | typeof NO_RECURRENCE) {
    onChange({
      ...task,
      recurring:
        choice === NO_RECURRENCE ? null : { frequency: choice, interval_detail: detailForFrequency(choice, detail) ?? "" },
    });
  }

  function chooseWeekday(day: number) {
    const next = toggleWeekday(detail, moment, day);
    if (next) onChange({ ...task, recurring: { frequency: "weekly", interval_detail: next } });
  }

  return (
    <>
      <SegmentedControl
        compact
        options={[
          { label: "No date", value: "none" as DayChoice },
          { label: "Today", value: "today" as DayChoice },
          { label: "Tomorrow", value: "tomorrow" as DayChoice },
          { label: chosen === "other" && moment ? formatDay(moment) : "Pick a date", value: "other" as DayChoice },
        ]}
        value={chosen}
        onChange={chooseDay}
      />
      {picking === "date" && (
        <DatePickerField value={date} onChange={(next) => onChange(withDate(task, next, now))} />
      )}

      {moment && (
        <>
          <TimePickerField value={time} onChange={(next) => onChange(withTime(task, next))} />

          <Text style={styles.label}>Length</Text>
          <DurationPicker
            compact
            value={task.duration_minutes}
            onChange={(duration_minutes) => onChange({ ...task, duration_minutes })}
          />
        </>
      )}

      <Text style={styles.label}>Repeats</Text>
      <SegmentedControl
        compact
        options={[
          { label: "Never", value: NO_RECURRENCE },
          { label: "Daily", value: "daily" as RecurringFrequency },
          { label: "Weekly", value: "weekly" as RecurringFrequency },
          { label: "Monthly", value: "monthly" as RecurringFrequency },
          { label: "Yearly", value: "yearly" as RecurringFrequency },
        ]}
        value={recurring?.frequency ?? NO_RECURRENCE}
        onChange={chooseRepeat}
      />
      {recurring?.frequency === "weekly" && (
        <WeekdayPicker selected={weeklyDays(detail, moment)} onToggle={chooseWeekday} />
      )}
    </>
  );
}

function MoreEditor({ task, onChange }: EditorProps) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  // Null for an event, which has no priority.
  const priority = effectivePriority(task);
  return (
    <>
      {priority && (
        <>
          <Text style={[styles.label, styles.labelFirst]}>Priority</Text>
          <SegmentedControl
            compact
            options={(["low", "normal", "high"] as Priority[]).map((value) => ({ label: PRIORITY_LABELS[value], value }))}
            value={priority}
            onChange={(next) => onChange({ ...task, priority: next })}
          />
          <Text style={styles.label}>Notes</Text>
        </>
      )}
      <TextInput
        style={styles.notes}
        value={task.notes ?? ""}
        onChangeText={(notes) => onChange({ ...task, notes: notes || null })}
        placeholder="Things to bring, a door code, anything to remember"
        placeholderTextColor={colors.textMuted}
        multiline
        textAlignVertical="top"
        accessibilityLabel="Notes"
      />
    </>
  );
}

function GroupRow({
  icon,
  name,
  summary,
  isEmpty = false,
  isOpen,
  onPress,
  isLast = false,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  // Read out before the summary, which doesn't name the group itself.
  name: string;
  summary: GroupSummary;
  // Nothing chosen yet, so the summary is an invitation to.
  isEmpty?: boolean;
  // Absent for a row that opens a screen of its own.
  isOpen?: boolean;
  onPress: () => void;
  isLast?: boolean;
  children?: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={!isLast && styles.rowBorder}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={[name, summary.title, summary.detail].filter(Boolean).join(", ")}
        accessibilityState={isOpen === undefined ? undefined : { expanded: isOpen }}
      >
        <Ionicons name={icon} size={20} color={colors.textSecondary} />
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, isEmpty && styles.rowTitleEmpty]} numberOfLines={2}>
            {summary.title}
          </Text>
          {!!summary.detail && (
            <Text style={styles.rowDetail} numberOfLines={1}>
              {summary.detail}
            </Text>
          )}
        </View>
        <Ionicons
          name={isOpen === undefined ? "chevron-forward" : isOpen ? "chevron-up" : "chevron-down"}
          size={18}
          color={colors.textMuted}
        />
      </Pressable>
      {isOpen && <View style={styles.editor}>{children}</View>}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  form: {
    gap: 10,
  },
  title: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: type.large,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    overflow: "hidden",
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pressed: {
    opacity: 0.6,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  rowTitleEmpty: {
    color: colors.accent,
  },
  rowDetail: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  editor: {
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 16,
  },
  label: {
    fontSize: type.caption,
    fontWeight: "600",
    color: colors.textSecondary,
    marginTop: 14,
    marginBottom: 6,
  },
  labelFirst: {
    marginTop: 0,
  },
  notes: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: type.body,
    color: colors.textPrimary,
  },
});
