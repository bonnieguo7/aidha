import { StyleSheet, View } from "react-native";
import { radius, type Palette } from "../lib/theme";
import { useStyles } from "../lib/useTheme";

// The frame every date and time picker sits in, so they look alike and centered.
export default function PickerCard({ children }: { children: React.ReactNode }) {
  const styles = useStyles(makeStyles);
  return <View style={styles.card}>{children}</View>;
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  card: {
    alignItems: "center",
    alignSelf: "stretch",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    padding: 8,
  },
});
