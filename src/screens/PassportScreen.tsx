import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import PuzzleBoard from "../components/PuzzleBoard";
import SkyScreen from "../components/SkyScreen";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import { useAuth } from "../lib/AuthContext";
import { fetchRecentDepartures } from "../lib/departures";
import { departureVerdict } from "../lib/departureTiming";
import {
  cityFor,
  completedMonths,
  countByMonth,
  monthDate,
  monthKey,
  monthLabel,
  nextMonth,
  readSettings,
  sideFor,
  levelFor,
  unrecordedMonths,
} from "../lib/puzzle";
import { CITY_ART } from "../lib/puzzleArt";
import { fetchPieceTimes, savePuzzleSettings } from "../lib/puzzleData";
import { useSky } from "../lib/SkyContext";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

const RECENT_DEPARTURES = 5;
const MARGIN = 16;
const PADDING = 14;
const GAP = 12;
const MAX_WIDTH = 520;

// Days of the month still to come, counting today.
function daysLeft(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
}

// This month's puzzle, and the passport of every city completed before.
export default function PassportScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { sky } = useSky();
  const { session } = useAuth();
  const settings = readSettings(session?.user.user_metadata);
  // Read when the load finishes, without reloading each time the session changes.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  // An Undo from the toast takes its piece back off, too.
  const { undoCount } = useAccomplishments();
  const [counts, setCounts] = useState<Map<string, number> | null>(null);
  const [onTime, setOnTime] = useState({ made: 0, of: 0 });
  const [error, setError] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // The completed month being looked at.
  const [open, setOpen] = useState<string | null>(null);
  const loadId = useRef(0);
  const { width } = useWindowDimensions();

  const load = useCallback(async () => {
    const id = ++loadId.current;
    const now = new Date();
    const [times, departures] = await Promise.all([
      fetchPieceTimes(new Date(0), nextMonth(now)),
      fetchRecentDepartures(RECENT_DEPARTURES),
    ]);
    if (id !== loadId.current) return;
    setError(!times);
    if (!times) return;
    const next = countByMonth(times);
    setCounts(next);
    setOnTime({
      made: (departures ?? []).filter((d) => departureVerdict(new Date(d.leaving_by), new Date(d.left_at)) !== "late").length,
      of: departures?.length ?? 0,
    });
    // Best-effort: if it can't be saved, it's tried again next time.
    const finished = unrecordedMonths(settingsRef.current, next, monthKey(now));
    if (finished.length > 0) {
      savePuzzleSettings({ ...settingsRef.current, finished: [...settingsRef.current.finished, ...finished] });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, undoCount])
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }

  const now = new Date();
  const current = monthKey(now);
  const city = cityFor(current);
  const side = sideFor(levelFor(settings, current));
  const total = side * side;
  const count = Math.min(counts?.get(current) ?? 0, total);
  const passport = counts ? completedMonths(settings, counts, current) : [];

  const contentWidth = Math.min(width - MARGIN * 2, MAX_WIDTH);
  const boardSize = contentWidth - PADDING * 2 - 2;
  const tileWidth = Math.floor((contentWidth - GAP) / 2);
  const left = daysLeft(now);

  return (
    <SkyScreen>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={sky.ink} />}
      >
        <View style={[styles.card, { width: contentWidth }]}>
          <Text style={styles.title}>{city.name}</Text>
          <Text style={styles.subtitle}>
            {city.country} · {monthLabel(current)}
          </Text>
          <View style={[styles.board, { width: boardSize, height: boardSize }]}>
            {error ? (
              <Pressable onPress={load} style={styles.centered} accessibilityRole="button">
                <Text style={styles.empty}>Couldn't count your pieces. Tap to try again.</Text>
              </Pressable>
            ) : !counts ? (
              <View style={styles.centered}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : (
              <View
                accessible
                accessibilityRole="image"
                accessibilityLabel={`${city.name} puzzle, ${count} of ${total} pieces`}
              >
                <PuzzleBoard month={current} side={side} count={count} size={boardSize} />
              </View>
            )}
          </View>
          {counts && !error && (
            <>
              <Text style={styles.progress}>
                {count === total ? "Complete. It's in your passport." : `${count} of ${total} pieces`}
              </Text>
              <Text style={styles.hint}>
                {count === total
                  ? `${cityFor(monthKey(nextMonth(now))).name} is next.`
                  : `${left === 1 ? "Last day" : `${left} days left`}. A piece for every task, habit or on-time exit.`}
              </Text>
            </>
          )}
        </View>

        {onTime.of > 1 && (
          <View style={[styles.summary, { width: contentWidth }]}>
            <Ionicons name="walk-outline" size={18} color={sky.ink} />
            <Text style={[styles.summaryText, { color: sky.ink }]}>
              Out the door in time for {onTime.made} of your last {onTime.of}
            </Text>
          </View>
        )}

        {counts && (
          <View style={{ width: contentWidth }}>
            <Text style={[styles.sectionTitle, { color: sky.ink }]}>Your passport</Text>
            {passport.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.empty}>No stamps yet. Finish a puzzle and its city goes in here.</Text>
              </View>
            ) : (
              <View style={styles.grid}>
                {passport.map((month) => (
                  <Pressable
                    key={month}
                    onPress={() => setOpen(month)}
                    style={({ pressed }) => [styles.tile, { width: tileWidth }, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={`${cityFor(month).name}, ${monthLabel(month)}`}
                  >
                    <Image source={CITY_ART[cityFor(month).id]} style={[styles.tileImage, { width: tileWidth - 2, height: tileWidth - 2 }]} />
                    <VisaStamp month={month} />
                    <Text style={styles.tileName} numberOfLines={1}>
                      {cityFor(month).name}
                    </Text>
                    <Text style={styles.tileMonth}>{monthLabel(month)}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <Modal visible={open !== null} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        {open && (
          <Pressable style={styles.backdrop} onPress={() => setOpen(null)} accessibilityLabel="Close" accessibilityRole="button">
            <View style={[styles.card, { width: contentWidth }]}>
              <Text style={styles.title}>{cityFor(open).name}</Text>
              <Text style={styles.subtitle}>
                {cityFor(open).country} · {monthLabel(open)}
              </Text>
              <View style={[styles.board, { width: boardSize, height: boardSize }]}>
                <PuzzleBoard month={open} side={sideFor(levelFor(settings, open))} count={Infinity} size={boardSize} />
                <VisaStamp month={open} />
              </View>
            </View>
          </Pressable>
        )}
      </Modal>
    </SkyScreen>
  );
}

// The passport stamp over a finished picture.
function VisaStamp({ month }: { month: string }) {
  const styles = useStyles(makeStyles);
  const date = monthDate(month);
  return (
    <View style={styles.stamp}>
      <View style={styles.stampRing}>
        <Ionicons name="airplane" size={13} color="#FFFFFF" />
        <Text style={styles.stampText}>
          {date.toLocaleDateString(undefined, { month: "short" }).toUpperCase()}
        </Text>
        <Text style={styles.stampText}>{date.getFullYear()}</Text>
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  content: {
    alignItems: "center",
    paddingVertical: 16,
    paddingBottom: 32,
  },
  card: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.large,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: PADDING,
  },
  title: {
    fontSize: type.title,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: 12,
  },
  board: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: 12,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  progress: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
    marginTop: 12,
  },
  hint: {
    fontSize: type.caption,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: 2,
    paddingHorizontal: 12,
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 14,
  },
  summaryText: {
    flexShrink: 1,
    fontSize: type.body,
    color: colors.textPrimary,
  },
  sectionTitle: {
    fontSize: type.caption,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: colors.textSecondary,
    marginTop: 24,
    marginBottom: 10,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  empty: {
    fontSize: type.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GAP,
  },
  tile: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    paddingBottom: 8,
  },
  tileImage: {
    marginBottom: 6,
  },
  tileName: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.textPrimary,
    paddingHorizontal: 10,
  },
  tileMonth: {
    fontSize: type.micro,
    color: colors.textSecondary,
    paddingHorizontal: 10,
    marginTop: 1,
  },
  pressed: {
    opacity: 0.6,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10,12,30,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  stamp: {
    position: "absolute",
    top: 8,
    right: 8,
    transform: [{ rotate: "-12deg" }],
    pointerEvents: "none",
  },
  stampRing: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    backgroundColor: "rgba(30,24,60,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  stampText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    lineHeight: 12,
  },
});
