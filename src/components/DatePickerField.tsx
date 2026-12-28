import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Platform, Pressable, StyleSheet, Text } from "react-native";
import PickerCard from "./PickerCard";
import { radius, type } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { Palette } from "../lib/theme";
import { useSky } from "../lib/SkyContext";

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function dateStringToDate(date: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function dateToDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// A real calendar-grid date picker (inline month view on iOS, the native
// calendar dialog on Android) in place of a free-text YYYY-MM-DD field.
// `value`/`onChange` still speak plain "YYYY-MM-DD" strings so callers don't
// need to change their draft state or save/cancel handling - only the input
// widget changes.
export default function DatePickerField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { period } = useSky();
  const colors = useColors();
  const datePickerFieldStyles = useStyles(makeDatePickerFieldStyles);
  const dateValue = dateStringToDate(value);

  if (Platform.OS === "android") {
    return (
      <Pressable
        accessibilityRole="button"
        style={datePickerFieldStyles.androidTrigger}
        onPress={() =>
          DateTimePickerAndroid.open({
            value: dateValue,
            mode: "date",
            onChange: (_event, selected) => {
              if (selected) onChange(dateToDateString(selected));
            },
          })
        }
      >
        <Text style={datePickerFieldStyles.androidTriggerText}>
          {dateValue.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
        </Text>
      </Pressable>
    );
  }

  return (
    <PickerCard>
      <DateTimePicker
        value={dateValue}
        mode="date"
        display="inline"
        accentColor={colors.accent}
        themeVariant={period === "night" ? "dark" : "light"}
        onChange={(_event, selected) => {
          if (selected) onChange(dateToDateString(selected));
        }}
      />
    </PickerCard>
  );
}

const makeDatePickerFieldStyles = (colors: Palette) => StyleSheet.create({
  androidTrigger: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.small,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  androidTriggerText: {
    fontSize: type.large,
    fontWeight: "600",
    color: colors.textPrimary,
  },
});
