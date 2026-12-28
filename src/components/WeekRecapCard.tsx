import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { WeekRecap } from "../lib/weekRecap";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SHOWN = 5;

const things = (n: number) => `${n} ${n === 1 ? "thing" : "things"}`;

// This week's recap: how much got done, which days, and what exactly.
export default function WeekRecapCard({ recap, onSeeAll }: { recap: WeekRecap; onSeeAll: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { count, lastWeek, comparison, days, wins } = recap;
  // With just one, say which it was.
  const finished = count === 1 ? (wins[0]?.days === null ? "1 task" : "1 habit") : `${count} tasks + habits`;
  return (
    <>
      <View style={styles.card}>
        <Text style={styles.lead}>{count > 0 ? "This week you finished" : "A fresh week"}</Text>
        {count > 0 ? (
          <>
            <Text style={styles.headline}>{finished}.</Text>
            <Text style={styles.congrats}>Congrats!</Text>
          </>
        ) : (
          <Text style={styles.empty}>
            Your first check-off will show up here.
            {lastWeek > 0 ? ` Last week you finished ${things(lastWeek)}.` : ""}
          </Text>
        )}
        {comparison && (
          <View style={styles.comparison}>
            <Ionicons name="trending-up" size={18} color={colors.success} />
            <Text style={styles.comparisonText}>{comparison}</Text>
          </View>
        )}
        <View style={styles.week}>
          {days.map((day, i) => (
            <View
              key={DAY_NAMES[i]}
              style={styles.day}
              accessible
              accessibilityLabel={`${DAY_NAMES[i]}: ${day === "done" ? "something done" : day === "open" ? "nothing done" : "still to come"}`}
            >
              <View style={[styles.dot, day === "done" && styles.dotDone, day === "ahead" && styles.dotAhead]}>
                {day === "done" && <Ionicons name="checkmark" size={18} color={colors.onSurfaceInverse} />}
              </View>
              <Text style={styles.dayLetter}>{DAY_LETTERS[i]}</Text>
            </View>
          ))}
        </View>
      </View>

      {wins.length > 0 && (
        <View style={[styles.card, styles.wins]}>
          {wins.slice(0, SHOWN).map((win, i) => (
            <View key={win.key} style={[styles.win, i > 0 && styles.divided]}>
              <Text style={styles.winTitle} numberOfLines={1}>
                {win.title}
              </Text>
              {win.days === null ? (
                <Ionicons name="checkmark" size={18} color={colors.success} accessibilityLabel="done" />
              ) : (
                <Text style={styles.winDays}>
                  {win.days} {win.days === 1 ? "day" : "days"}
                </Text>
              )}
            </View>
          ))}
          <Pressable onPress={onSeeAll} style={[styles.win, styles.divided]} accessibilityRole="button">
            <Text style={styles.seeAll}>See everything you did</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.accent} />
          </Pressable>
        </View>
      )}
    </>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  lead: {
    fontSize: type.body,
    color: colors.textSecondary,
  },
  congrats: {
    fontSize: type.title,
    fontWeight: "700",
    color: colors.accent,
    marginBottom: 4,
  },
  headline: {
    fontSize: type.heading,
    fontWeight: "800",
    color: colors.textPrimary,
    fontVariant: ["tabular-nums"],
  },
  empty: {
    fontSize: type.large,
    lineHeight: 23,
    color: colors.textPrimary,
    marginTop: 4,
  },
  comparison: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 2,
  },
  comparisonText: {
    flex: 1,
    fontSize: type.body,
    fontWeight: "600",
    color: colors.success,
  },
  week: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 16,
  },
  day: {
    alignItems: "center",
    gap: 4,
  },
  dot: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.successSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  dotDone: {
    backgroundColor: colors.success,
  },
  dotAhead: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: colors.border,
  },
  dayLetter: {
    fontSize: type.micro,
    color: colors.textSecondary,
  },
  wins: {
    marginTop: 10,
    paddingVertical: 2,
  },
  win: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 46,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  winTitle: {
    flex: 1,
    fontSize: type.body,
    color: colors.textPrimary,
  },
  winDays: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.success,
    fontVariant: ["tabular-nums"],
  },
  seeAll: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
});
