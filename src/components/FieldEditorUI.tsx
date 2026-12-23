import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { DURATION_PRESETS, formatDuration, parseDurationInput } from "../lib/duration";
import { colors, radius, type } from "../lib/theme";

// Shared field-row/segmented-control UI, originally built for EditTaskScreen's
// per-field editors and extracted here so the pre-save task editor (NewTaskScreen)
// can reuse the same look without duplicating it.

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

const PRESET_MINUTES: readonly number[] = DURATION_PRESETS;

// One-tap lengths plus a free-typed number of minutes for anything else. Calls
// onChange(null) for "None" (no duration), a whole number of minutes otherwise;
// a half-typed or out-of-range custom value leaves the last valid choice alone.
export function DurationPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (minutes: number | null) => void;
}) {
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
        options={options}
        value={selected}
        onChange={(choice) => {
          setCustomText("");
          onChange(choice === "none" ? null : Number(choice));
        }}
      />
      <TextInput
        style={[fieldEditorStyles.inlineInput, fieldEditorStyles.recurrenceDetailInput]}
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

export function FieldRow({
  icon,
  iconBackground,
  iconColor = colors.textSecondary,
  label,
  value,
  valueColor,
  expanded,
  onToggle,
  bordered = true,
  readOnly = false,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconBackground?: string;
  iconColor?: string;
  label: string;
  value: string;
  valueColor?: string;
  expanded: boolean;
  onToggle: () => void;
  bordered?: boolean;
  readOnly?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <View style={[fieldEditorStyles.fieldRow, bordered && fieldEditorStyles.fieldRowBorder]}>
      <Pressable
        style={fieldEditorStyles.fieldRowHeader}
        onPress={onToggle}
        disabled={readOnly}
        accessibilityRole={readOnly ? undefined : "button"}
        accessibilityState={children && !readOnly ? { expanded } : undefined}
      >
        <View style={[fieldEditorStyles.fieldIcon, iconBackground ? { backgroundColor: iconBackground } : null]}>
          <Ionicons name={icon} size={16} color={iconColor} />
        </View>
        <View style={fieldEditorStyles.fieldRowText}>
          <Text style={fieldEditorStyles.fieldRowLabel}>{label}</Text>
          <Text style={[fieldEditorStyles.fieldRowValue, valueColor ? { color: valueColor } : null]} numberOfLines={1}>
            {value}
          </Text>
        </View>
        {!readOnly && (
          <Ionicons
            name={!children ? "chevron-forward" : expanded ? "chevron-up" : "chevron-down"}
            size={18}
            color={colors.textMuted}
          />
        )}
      </Pressable>
      {expanded && <View style={fieldEditorStyles.fieldEditor}>{children}</View>}
    </View>
  );
}

export const fieldEditorStyles = StyleSheet.create({
  detailsCard: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.medium,
    overflow: "hidden",
  },
  fieldRow: {
    paddingHorizontal: 12,
  },
  fieldRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  fieldRowHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 12,
  },
  fieldIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.small,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  fieldRowText: {
    flex: 1,
  },
  fieldRowLabel: {
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  fieldRowValue: {
    fontSize: type.large,
    color: colors.textPrimary,
    fontWeight: "500",
    marginTop: 1,
  },
  fieldEditor: {
    paddingBottom: 14,
  },
  inlineEditorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
  },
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
  recurrenceDetailInput: {
    marginTop: 10,
  },
  notesInput: {
    flex: 0,
    minHeight: 100,
    marginTop: 8,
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
