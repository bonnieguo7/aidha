import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import DateTimeField from "./DateTimeField";
import { isoToLocalNaive, localNaiveToUtcIso } from "../lib/localDatetime";
import { formatUntil, snoozeChoices } from "../lib/snoozeTask";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { TaskRow } from "../types/task";

// The snooze menu: a few one-tap times, or any date and time. Mount it per task
// (it takes its starting values from the task it opens with).
export default function SnoozeSheet({
  task,
  onSnooze,
  onClose,
}: {
  task: TaskRow;
  // Resolves to an error message, or null once it's saved.
  onSnooze: (until: Date) => Promise<string | null>;
  onClose: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [choices] = useState(() => snoozeChoices(task));
  const [isCustom, setIsCustom] = useState(false);
  // The pickers start on the "tomorrow" choice.
  const [start] = useState(() => isoToLocalNaive(choices.find((c) => c.option === "tomorrow")!.until.toISOString())!);
  const [date, setDate] = useState(start.slice(0, 10));
  const [time, setTime] = useState(start.slice(11, 16));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const custom = new Date(localNaiveToUtcIso(`${date}T${time}`));
  const isPast = custom <= new Date();

  async function choose(until: Date) {
    if (until <= new Date()) {
      setError("That time has already passed. Pick a later one.");
      return;
    }
    setError(null);
    setIsSaving(true);
    const saveError = await onSnooze(until);
    if (saveError) {
      setIsSaving(false);
      setError(`Couldn't snooze it. ${saveError}`);
      return;
    }
    onClose();
  }

  function close() {
    if (!isSaving) onClose();
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={styles.wrap}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]} accessibilityViewIsModal>
          <ScrollView bounces={false}>
            <Text style={styles.heading}>Snooze until</Text>
            <Text style={styles.task} numberOfLines={2}>
              {task.title}
            </Text>

            {!isCustom ? (
              <>
                {choices.map((choice) => (
                  <Pressable
                    key={choice.option}
                    onPress={() => choose(choice.until)}
                    disabled={isSaving}
                    style={({ pressed }) => [styles.choice, (pressed || isSaving) && styles.dimmed]}
                    accessibilityRole="button"
                  >
                    <Text style={styles.choiceText}>{choice.label}</Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => setIsCustom(true)}
                  disabled={isSaving}
                  style={({ pressed }) => [styles.choice, (pressed || isSaving) && styles.dimmed]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.choiceText, styles.customText]}>Pick a date & time</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.accent} />
                </Pressable>
              </>
            ) : (
              <View style={styles.pickers}>
                <DateTimeField
                  date={date}
                  time={time}
                  minimumDate={new Date()}
                  onChange={(nextDate, nextTime) => {
                    setDate(nextDate);
                    setTime(nextTime);
                  }}
                />
                {task.recurring_frequency && (
                  <Text style={styles.note}>This task repeats. Changing its time or day can change future repeats too.</Text>
                )}
                <Pressable
                  onPress={() => choose(custom)}
                  disabled={isSaving || isPast}
                  style={[styles.save, (isSaving || isPast) && styles.dimmed]}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isSaving || isPast }}
                >
                  {isSaving ? (
                    <ActivityIndicator color={colors.onSurfaceInverse} size="small" />
                  ) : (
                    <Text style={styles.saveText}>
                      {isPast ? "Pick a time in the future" : `Snooze until ${formatUntil(custom)}`}
                    </Text>
                  )}
                </Pressable>
              </View>
            )}

            {error && (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {error}
              </Text>
            )}

            <Pressable
              onPress={isCustom ? () => setIsCustom(false) : close}
              disabled={isSaving}
              style={styles.cancel}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>{isCustom ? "Back" : "Cancel"}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(36,30,27,0.4)",
  },
  sheet: {
    maxHeight: "92%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  heading: {
    fontSize: type.title,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  task: {
    fontSize: type.body,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: 8,
  },
  choice: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  choiceText: {
    fontSize: type.large,
    color: colors.textPrimary,
  },
  customText: {
    fontWeight: "600",
    color: colors.accent,
  },
  pickers: {
    gap: 8,
  },
  note: {
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  save: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  saveText: {
    fontSize: type.large,
    fontWeight: "600",
    color: colors.onSurfaceInverse,
  },
  dimmed: {
    opacity: 0.5,
  },
  error: {
    fontSize: type.body,
    color: colors.danger,
    marginTop: 12,
  },
  cancel: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: {
    fontSize: type.large,
    color: colors.textSecondary,
  },
});
