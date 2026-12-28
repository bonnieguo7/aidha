import DateTimePicker from "@react-native-community/datetimepicker";
import { Platform, StyleSheet, View } from "react-native";
import DatePickerField from "./DatePickerField";
import PickerCard from "./PickerCard";
import TimePickerField from "./TimePickerField";
import { useColors } from "../lib/useTheme";
import { useSky } from "../lib/SkyContext";

const pad = (n: number) => String(n).padStart(2, "0");

// A date and time picked together. Speaks the same "YYYY-MM-DD" and "HH:MM"
// strings as the separate fields; while they're empty it shows the next round
// hour today, and leaves them empty until something is picked.
export default function DateTimeField({
  date,
  time,
  onChange,
  minimumDate,
}: {
  date: string;
  time: string;
  onChange: (date: string, time: string) => void;
  minimumDate?: Date;
}) {
  const { period } = useSky();
  const colors = useColors();
  if (Platform.OS !== "ios") {
    return (
      <View style={styles.fields}>
        <DatePickerField value={date} onChange={(next) => onChange(next, time)} />
        <TimePickerField value={time} onChange={(next) => onChange(date, next)} />
      </View>
    );
  }

  const now = new Date();
  const [year, month, day] = date ? date.split("-").map(Number) : [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const [hours, minutes] = time ? time.split(":").map(Number) : [now.getHours() + 1, 0];

  // One control: the month, with the time under it.
  return (
    <PickerCard>
      <DateTimePicker
        value={new Date(year, month - 1, day, hours, minutes)}
        mode="datetime"
        display="inline"
        minimumDate={minimumDate}
        accentColor={colors.accent}
        themeVariant={period === "night" ? "dark" : "light"}
        onChange={(_event, selected) => {
          if (!selected) return;
          onChange(
            `${selected.getFullYear()}-${pad(selected.getMonth() + 1)}-${pad(selected.getDate())}`,
            `${pad(selected.getHours())}:${pad(selected.getMinutes())}`
          );
        }}
      />
    </PickerCard>
  );
}

const styles = StyleSheet.create({
  fields: {
    alignSelf: "stretch",
    gap: 8,
  },
});
