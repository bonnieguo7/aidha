import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { DURATION_PRESETS, formatDuration, parseDurationInput } from "../lib/duration";
import { WEEK_ORDER } from "../lib/recurrenceLabel";
import { radius, type } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { Palette } from "../lib/theme";

// The controls for choosing a task's or habit's details, shared by the forms for
// new ones and the pages of saved ones.

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  compact = false,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
  // Smaller chips, for a row of choices inside a card.
  compact?: boolean;
}) {
  const fieldEditorStyles = useStyles(makeFieldEditorStyles);
  return (
    <View style={[fieldEditorStyles.segmentedControl, compact && fieldEditorStyles.segmentedControlCompact]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[
              fieldEditorStyles.segment,
              compact && fieldEditorStyles.segmentCompact,
              selected && fieldEditorStyles.segmentSelected,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
          >
            <Text
              style={[
                fieldEditorStyles.segmentText,
                compact && fieldEditorStyles.segmentTextCompact,
                selected && fieldEditorStyles.segmentTextSelected,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Which days a weekly repeat falls on (0 is Sunday).
export function WeekdayPicker({
  selected,
  onToggle,
  disabled = false,
}: {
  selected: number[];
  onToggle: (day: number) => void;
  disabled?: boolean;
}) {
  const fieldEditorStyles = useStyles(makeFieldEditorStyles);
  return (
    <View style={fieldEditorStyles.weekdays}>
      {WEEK_ORDER.map((day) => {
        const isSelected = selected.includes(day);
        return (
          <Pressable
            key={day}
            onPress={() => onToggle(day)}
            disabled={disabled}
            style={[fieldEditorStyles.weekday, isSelected && fieldEditorStyles.weekdaySelected]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isSelected }}
            accessibilityLabel={WEEKDAY_LABELS[day]}
          >
            <Text style={[fieldEditorStyles.weekdayText, isSelected && fieldEditorStyles.weekdayTextSelected]}>
              {WEEKDAY_LABELS[day].charAt(0)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const PRESET_MINUTES: readonly number[] = DURATION_PRESETS;

// One-tap lengths plus a free-typed number of minutes for anything else. Calls
// onChange(null) for "None" (no duration), a whole number of minutes otherwise;
// a half-typed or out-of-range custom value leaves the last valid choice alone.
export function DurationPicker({
  value,
  onChange,
  compact = false,
}: {
  value: number | null;
  onChange: (minutes: number | null) => void;
  compact?: boolean;
}) {
  const colors = useColors();
  const fieldEditorStyles = useStyles(makeFieldEditorStyles);
  const isPreset = value !== null && PRESET_MINUTES.includes(value);
  const [customText, setCustomText] = useState(value !== null && !isPreset ? String(value) : "");
  const customInvalid = customText.trim() !== "" && parseDurationInput(customText) === null;

  const options = [
    { label: "None", value: "none" },
    ...DURATION_PRESETS.map((minutes) => ({ label: formatDuration(minutes), value: String(minutes) })),
  ];
  // A custom length matches no chip, so none is highlighted.
  const selected = value === null ? "none" : isPreset ? String(value) : "";

  return (
    <View>
      <SegmentedControl
        compact={compact}
        options={options}
        value={selected}
        onChange={(choice) => {
          setCustomText("");
          onChange(choice === "none" ? null : Number(choice));
        }}
      />
      <TextInput
        style={[fieldEditorStyles.inlineInput, fieldEditorStyles.durationInput, compact && fieldEditorStyles.durationInputCompact]}
        value={customText}
        onChangeText={(text) => {
          setCustomText(text);
          const minutes = parseDurationInput(text);
          if (minutes !== null) onChange(minutes);
        }}
        // Leaving the field with something unusable in it snaps back to the
        // last valid choice, so what's shown is what Save will store.
        onBlur={() => {
          if (customInvalid) setCustomText(value !== null && !isPreset ? String(value) : "");
        }}
        placeholder="Or type minutes (5-1440)"
        placeholderTextColor={colors.textMuted}
        keyboardType="number-pad"
      />
      {customInvalid && <Text style={fieldEditorStyles.durationHint}>Enter a whole number from 5 to 1440.</Text>}
    </View>
  );
}

export function EditorActions({
  onSave,
  onCancel,
  saving,
}: {
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const colors = useColors();
  const fieldEditorStyles = useStyles(makeFieldEditorStyles);
  return (
    <View style={fieldEditorStyles.editorActionsRow}>
      <Pressable
        accessibilityRole="button"
        onPress={onSave}
        disabled={saving}
        style={[fieldEditorStyles.saveChip, saving && fieldEditorStyles.buttonDisabled]}
      >
        {saving ? (
          <ActivityIndicator color={colors.onSurfaceInverse} size="small" />
        ) : (
          <Text style={fieldEditorStyles.saveChipText}>Save</Text>
        )}
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onCancel} disabled={saving} hitSlop={8}>
        <Text style={fieldEditorStyles.cancelLink}>Cancel</Text>
      </Pressable>
    </View>
  );
}

export const makeFieldEditorStyles = (colors: Palette) => StyleSheet.create({
  inlineInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.small,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: type.body,
    color: colors.textPrimary,
  },
  durationInput: {
    marginTop: 10,
  },
  durationInputCompact: {
    borderColor: colors.border,
  },
  segmentedControl: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  segment: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentedControlCompact: {
    gap: 6,
  },
  segmentCompact: {
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  segmentTextCompact: {
    fontSize: type.caption,
  },
  segmentSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  segmentText: {
    fontSize: type.body,
    color: colors.textPrimary,
    fontWeight: "500",
  },
  segmentTextSelected: {
    color: colors.onSurfaceInverse,
  },
  weekdays: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
  },
  weekday: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  weekdaySelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  weekdayText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  weekdayTextSelected: {
    color: colors.onSurfaceInverse,
  },
  editorActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 10,
  },
  saveChip: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  saveChipText: {
    color: colors.onSurfaceInverse,
    fontSize: type.body,
    fontWeight: "600",
  },
  cancelLink: {
    color: colors.textSecondary,
    fontSize: type.body,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  durationHint: {
    marginTop: 6,
    fontSize: type.caption,
    color: colors.danger,
  },
});
