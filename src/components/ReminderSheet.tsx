import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import DateTimeField from "./DateTimeField";
import { reminderChoices } from "../lib/reminderChoices";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

const pad = (n: number) => String(n).padStart(2, "0");

const dateString = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeString = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// The next round hour, as a starting point for the picker.
function nextHour(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
}

// Asks when to be reminded about a checklist item: a tap for the usual times,
// or any date and time.
export default function ReminderSheet({
  title,
  startsAt,
  isSaving,
  onPick,
  onClose,
}: {
  title: string;
  startsAt: string | null;
  isSaving: boolean;
  onPick: (at: Date) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const now = new Date();
  const [isCustom, setIsCustom] = useState(false);
  const [custom, setCustom] = useState(() => nextHour(new Date()));
  const isPast = custom.getTime() <= Date.now();
  const customLabel = custom.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Cancel" />
      <View style={styles.sheet}>
        <ScrollView bounces={false} contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Text style={styles.heading}>Remind me to</Text>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
          </View>

          {isCustom ? (
            <>
              <DateTimeField
                date={dateString(custom)}
                time={timeString(custom)}
                minimumDate={now}
                onChange={(date, time) => setCustom(new Date(`${date}T${time}:00`))}
              />
              <Pressable
                onPress={() => onPick(custom)}
                disabled={isSaving || isPast}
                style={[styles.button, (isSaving || isPast) && styles.buttonOff]}
                accessibilityRole="button"
              >
                <Text style={styles.buttonText}>{isPast ? "That time has passed" : `Remind me ${customLabel}`}</Text>
              </Pressable>
              <Pressable onPress={() => setIsCustom(false)} style={styles.back} accessibilityRole="button">
                <Ionicons name="chevron-back" size={16} color={colors.accent} />
                <Text style={styles.backText}>Quick times</Text>
              </Pressable>
            </>
          ) : (
            <>
              {reminderChoices(now, startsAt).map((choice) => (
                <Pressable
                  key={choice.label}
                  onPress={() => onPick(choice.at)}
                  disabled={isSaving}
                  style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <Text style={styles.choiceLabel}>{choice.label}</Text>
                  <Text style={styles.choiceTime}>
                    {choice.at.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => setIsCustom(true)}
                style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                <Text style={styles.choiceLabel}>Pick a time</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            </>
          )}
          {isSaving && <ActivityIndicator color={colors.accent} />}
        </ScrollView>
      </View>
    </Modal>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(36, 30, 27, 0.4)",
  },
  sheet: {
    maxHeight: "90%",
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.large,
    borderTopRightRadius: radius.large,
  },
  content: {
    padding: 16,
    paddingBottom: 36,
    gap: 8,
  },
  header: {
    alignItems: "center",
    marginBottom: 6,
  },
  heading: {
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  title: {
    textAlign: "center",
    fontSize: type.title,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  back: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 8,
  },
  backText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  choiceLabel: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  choiceTime: {
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  button: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: 13,
  },
  buttonOff: {
    opacity: 0.5,
  },
  buttonText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.onSurfaceInverse,
  },
  pressed: {
    opacity: 0.6,
  },
});
