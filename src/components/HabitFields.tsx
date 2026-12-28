import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SegmentedControl } from "./FieldEditorUI";
import TimePickerField from "./TimePickerField";
import { automaticIcon, chosenIcon, habitIcon, ICON_CHOICES } from "../lib/habitLook";
import { cadenceLabel, formatReminderTime, MAX_TARGET } from "../lib/habits";
import { healthAvailable, requestHealthAccess } from "../lib/health";
import { goalFor, goalLabel, HEALTH_METRICS, parseGoal } from "../lib/healthHabits";
import { fetchCheckinSettings } from "../lib/morningCheckin";
import { ensureNotificationPermission } from "../lib/notifications";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { HabitCadence, HabitDraft, HealthMetric } from "../types/habit";

const DEFAULT_REMINDER = "20:00";
const PERIOD: Record<HabitCadence, string> = { daily: "day", weekly: "week", monthly: "month" };
const METRICS = Object.keys(HEALTH_METRICS) as HealthMetric[];

// A habit's settings: one line each, saved as they're changed. onChange gets
// just what changed - the new habit screen keeps it in memory, the habit's own
// screen writes it to the database.
export default function HabitFields({
  habit,
  onChange,
  instant = false,
}: {
  habit: HabitDraft;
  onChange: (patch: Partial<HabitDraft>) => void;
  // Pass typing on as it happens, rather than when the box is left - for a form
  // with its own Save button.
  instant?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [open, setOpen] = useState<"icon" | "repeats" | "health" | "reminder" | null>(null);
  const toggle = (key: "icon" | "repeats" | "health" | "reminder") => setOpen((current) => (current === key ? null : key));

  // Daily check-ins stand in for habit reminders, so say so.
  const [checkInsOn, setCheckInsOn] = useState(false);
  useEffect(() => {
    fetchCheckinSettings()
      .then((s) => setCheckInsOn(Boolean(s && s.check_ins !== "off")))
      .catch(() => {});
  }, []);

  const [notes, setNotes] = useState(habit.notes ?? "");
  const metric = habit.health_metric ?? null;
  const goalRange = metric ? HEALTH_METRICS[metric].goal : null;
  const savedGoal = goalRange && metric ? String(goalFor(metric, habit.health_goal)) : "";
  const [goalText, setGoalText] = useState(savedGoal);
  const [typing, setTyping] = useState<"notes" | "goal" | null>(null);

  useEffect(() => {
    if (typing !== "notes") setNotes(habit.notes ?? "");
    if (typing !== "goal") setGoalText(savedGoal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [habit.notes, savedGoal]);

  const goalInvalid = Boolean(goalRange) && metric !== null && parseGoal(metric, goalText) === null;

  function commitNotes(text: string) {
    if ((text.trim() || null) !== (habit.notes ?? null)) onChange({ notes: text });
  }

  function commitGoal(text: string) {
    const goal = metric ? parseGoal(metric, text) : null;
    if (goal !== null && goal !== habit.health_goal) onChange({ health_goal: goal });
  }

  // Leaving the screen while still typing saves what was typed.
  const commitRef = useRef(() => {});
  commitRef.current = () => {
    if (instant) return;
    commitNotes(notes);
    commitGoal(goalText);
  };
  useEffect(() => () => commitRef.current(), []);

  async function chooseMetric(next: HealthMetric | null) {
    if (next === metric) return;
    if (next) await requestHealthAccess([next]);
    onChange({ health_metric: next, health_goal: next && HEALTH_METRICS[next].goal ? goalFor(next, null) : null });
  }

  async function setReminder(on: boolean) {
    if (!on) {
      setOpen((current) => (current === "reminder" ? null : current));
      onChange({ reminder_time: null });
      return;
    }
    onChange({ reminder_time: DEFAULT_REMINDER });
    setOpen("reminder");
    if (!(await ensureNotificationPermission())) {
      Alert.alert(
        "Notifications are off",
        "The reminder is saved, but you won't get it until notifications are turned on for Aidha in Settings."
      );
    }
  }

  const picked = chosenIcon(habit);
  const onceADay = Boolean(metric) && habit.cadence === "daily";
  const maxTarget = MAX_TARGET[habit.cadence];
  const target = onceADay ? 1 : Math.min(habit.target_count, maxTarget);

  return (
    <View style={styles.card}>
      <Row
        label="Icon"
        value={<MaterialCommunityIcons name={habitIcon(habit)} size={22} color={colors.accent} />}
        spokenValue={ICON_CHOICES.find((choice) => choice.icon === habitIcon(habit))?.label}
        expanded={open === "icon"}
        onPress={() => toggle("icon")}
      />
      {open === "icon" && (
        <View style={styles.editor}>
          <Pressable
            onPress={() => onChange({ icon: null })}
            style={styles.choice}
            accessibilityRole="radio"
            accessibilityState={{ selected: picked === null }}
          >
            <View style={styles.automatic}>
              <MaterialCommunityIcons name={automaticIcon(habit)} size={22} color={colors.textSecondary} />
              <Text style={styles.choiceText}>Match the name</Text>
            </View>
            {picked === null && <Ionicons name="checkmark" size={18} color={colors.accent} />}
          </Pressable>
          <View style={styles.icons}>
            {ICON_CHOICES.map(({ icon, label }) => (
              <Pressable
                key={icon}
                onPress={() => onChange({ icon })}
                style={({ pressed }) => [styles.icon, icon === picked && styles.iconPicked, pressed && styles.disabled]}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ selected: icon === picked }}
              >
                <MaterialCommunityIcons
                  name={icon}
                  size={24}
                  color={icon === picked ? colors.onSurfaceInverse : colors.textSecondary}
                />
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <Row
        divided
        label="Repeats"
        value={cadenceLabel(habit.cadence, target)}
        expanded={open === "repeats"}
        onPress={() => toggle("repeats")}
      />
      {open === "repeats" && (
        <View style={styles.editor}>
          <SegmentedControl
            compact
            options={[
              { label: "Daily", value: "daily" as HabitCadence },
              { label: "Weekly", value: "weekly" as HabitCadence },
              { label: "Monthly", value: "monthly" as HabitCadence },
            ]}
            value={habit.cadence}
            onChange={(cadence) => onChange({ cadence })}
          />
          {!onceADay && (
            <View style={styles.stepper}>
              <Stepper icon="remove" label="Fewer times" disabled={target <= 1} onPress={() => onChange({ target_count: target - 1 })} />
              <Text style={styles.stepperText}>
                {target} {target === 1 ? "time" : "times"} a {PERIOD[habit.cadence]}
              </Text>
              <Stepper icon="add" label="More times" disabled={target >= maxTarget} onPress={() => onChange({ target_count: target + 1 })} />
            </View>
          )}
        </View>
      )}

      {healthAvailable() && (
        <>
          <Row
            divided
            label="Apple Health"
            value={metric ? goalLabel(metric, habit.health_goal) : "Off"}
            expanded={open === "health"}
            onPress={() => toggle("health")}
          />
          {open === "health" && (
            <View style={styles.editor}>
              {[null, ...METRICS].map((option) => (
                <Pressable
                  key={option ?? "off"}
                  onPress={() => chooseMetric(option)}
                  style={styles.choice}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: option === metric }}
                >
                  <Text style={styles.choiceText}>{option ? HEALTH_METRICS[option].label : "Off"}</Text>
                  {option === metric && <Ionicons name="checkmark" size={18} color={colors.accent} />}
                </Pressable>
              ))}
              {goalRange && (
                <View style={styles.goalRow}>
                  <Text style={styles.choiceText}>Daily goal</Text>
                  <TextInput
                    style={styles.goalInput}
                    value={goalText}
                    onChangeText={(text) => {
                      setGoalText(text);
                      if (instant) commitGoal(text);
                    }}
                    onFocus={() => setTyping("goal")}
                    onBlur={() => {
                      setTyping(null);
                      if (goalInvalid) setGoalText(savedGoal);
                      else commitGoal(goalText);
                    }}
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                    accessibilityLabel={`Daily goal in ${goalRange.unit}`}
                  />
                  <Text style={styles.unit}>{goalRange.unit}</Text>
                </View>
              )}
              {typing === "goal" && goalInvalid && (
                <Text style={styles.invalid}>
                  Enter a number from {goalRange!.min} to {goalRange!.max}.
                </Text>
              )}
            </View>
          )}
        </>
      )}

      <View style={[styles.row, styles.divided]}>
        <Text style={styles.label}>Reminder</Text>
        <View style={styles.rowEnd}>
          {habit.reminder_time && (
            <Pressable
              onPress={() => toggle("reminder")}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityState={{ expanded: open === "reminder" }}
              accessibilityHint="Changes the reminder time"
            >
              <Text style={styles.time}>{formatReminderTime(habit.reminder_time)}</Text>
            </Pressable>
          )}
          <Switch
            value={Boolean(habit.reminder_time)}
            onValueChange={setReminder}
            trackColor={{ true: colors.accent }}
            accessibilityLabel="Reminder"
          />
        </View>
      </View>
      {habit.reminder_time && open === "reminder" && (
        <View style={styles.editor}>
          <Text style={styles.hint}>
            {habit.cadence === "daily"
              ? "On days you haven't done it yet."
              : `When the ${PERIOD[habit.cadence]} is nearly over and it's still not done.`}
          </Text>
          <TimePickerField value={habit.reminder_time} onChange={(reminder_time) => onChange({ reminder_time })} />
        </View>
      )}
      {habit.reminder_time && checkInsOn && (
        <Text style={styles.paused}>Paused while daily check-ins are on (see Profile).</Text>
      )}

      <TextInput
        style={[styles.notes, styles.divided]}
        value={notes}
        onChangeText={(text) => {
          setNotes(text);
          if (instant) onChange({ notes: text });
        }}
        onFocus={() => setTyping("notes")}
        onBlur={() => {
          setTyping(null);
          if (!instant) commitNotes(notes);
        }}
        placeholder="Add notes"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Notes"
        multiline
        scrollEnabled={false}
      />
    </View>
  );
}

function Row({
  label,
  value,
  spokenValue,
  expanded,
  onPress,
  divided = false,
}: {
  label: string;
  value: ReactNode;
  // For a value that isn't text.
  spokenValue?: string;
  expanded: boolean;
  onPress: () => void;
  divided?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, divided && styles.divided]}
      accessibilityRole="button"
      accessibilityLabel={spokenValue ? `${label}, ${spokenValue}` : undefined}
      accessibilityState={{ expanded }}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.rowEnd}>
        {typeof value === "string" ? (
          <Text style={styles.value} numberOfLines={1}>
            {value}
          </Text>
        ) : (
          value
        )}
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

function Stepper({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: "add" | "remove";
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.stepperButton, disabled && styles.disabled]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={18} color={colors.textPrimary} />
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  // The same white outlined card as the rest of the habit page.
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
    justifyContent: "space-between",
    gap: 12,
    minHeight: 50,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowEnd: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
    flexShrink: 1,
  },
  label: {
    fontSize: type.body,
    color: colors.textPrimary,
  },
  value: {
    fontSize: type.body,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  time: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
  editor: {
    paddingBottom: 12,
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 12,
  },
  stepperButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
    minWidth: 130,
    textAlign: "center",
  },
  disabled: {
    opacity: 0.4,
  },
  automatic: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  icons: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 6,
    marginTop: 6,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  iconPicked: {
    backgroundColor: colors.accent,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 40,
    paddingLeft: 12,
  },
  choiceText: {
    fontSize: type.body,
    color: colors.textPrimary,
  },
  goalRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
    paddingLeft: 12,
  },
  goalInput: {
    flex: 1,
    textAlign: "right",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: type.body,
    color: colors.textPrimary,
  },
  unit: {
    fontSize: type.body,
    color: colors.textSecondary,
  },
  invalid: {
    marginTop: 6,
    fontSize: type.caption,
    color: colors.danger,
  },
  hint: {
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  paused: {
    fontSize: type.caption,
    color: colors.warning,
    paddingBottom: 10,
  },
  notes: {
    minHeight: 50,
    paddingTop: 15,
    paddingBottom: 15,
    fontSize: type.body,
    color: colors.textPrimary,
  },
});
