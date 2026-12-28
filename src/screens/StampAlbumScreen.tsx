import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import PostmarkedStamp from "../components/PostmarkedStamp";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import { departureStamp, fetchRecentDepartures } from "../lib/departures";
import { fetchStamps } from "../lib/fetchStamps";
import { clockTime, VERDICT_LABEL, type Stamp } from "../lib/stamps";
import { palettes, radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import SkyScreen from "../components/SkyScreen";
import { useSky } from "../lib/SkyContext";

const RECENT_DEPARTURES = 5;
const PAGE_MARGIN = 16;
const PAGE_PADDING = 14;
const GAP = 12;
const MAX_PAGE_WIDTH = 520;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

function dayTitle(day: Date, today: Date): string {
  if (day.getTime() === today.getTime()) return "Today";
  if (day.getTime() === addDays(today, -1).getTime()) return "Yesterday";
  return day.toLocaleDateString(undefined, { weekday: "long" });
}

// The stamp album: one page per day, with a stamp for each task and habit done
// and each time the user tapped "I left!". Blank days are just blank.
export default function StampAlbumScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  // An Undo from the toast takes its stamp off the page, too.
  const { undoCount } = useAccomplishments();
  const today = startOfDay(new Date());
  const [day, setDay] = useState(today);
  const [stamps, setStamps] = useState<Stamp[] | null>(null);
  const [recent, setRecent] = useState<Stamp[]>([]);
  const [error, setError] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { sky } = useSky();
  const loadId = useRef(0);
  const { width } = useWindowDimensions();

  const load = useCallback(async () => {
    const id = ++loadId.current;
    const [page, departures] = await Promise.all([
      fetchStamps(day, addDays(day, 1)),
      fetchRecentDepartures(RECENT_DEPARTURES),
    ]);
    if (id !== loadId.current) return;
    setError(!page);
    setStamps(page);
    setRecent((departures ?? []).map(departureStamp));
  }, [day]);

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

  function turnTo(next: Date) {
    setStamps(null);
    setError(false);
    setDay(next);
  }

  const isToday = day.getTime() >= today.getTime();
  const pageWidth = Math.min(width - PAGE_MARGIN * 2, MAX_PAGE_WIDTH);
  // Three across on a phone.
  const stampWidth = Math.floor((pageWidth - PAGE_PADDING * 2 - 2 - GAP * 2) / 3);
  const onTime = recent.filter((s) => s.verdict !== "late").length;

  return (
    <SkyScreen>
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={sky.ink} />}
    >
      <View style={[styles.header, { width: pageWidth }]}>
        <Pressable
          onPress={() => turnTo(addDays(day, -1))}
          style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Previous day"
        >
          <Ionicons name="chevron-back" size={22} color={sky.ink} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: sky.ink }]}>{dayTitle(day, today)}</Text>
          <Text style={[styles.date, { color: sky.muted }]}>
            {day.toLocaleDateString(undefined, { month: "long", day: "numeric" })}
            {stamps && stamps.length > 0 ? ` · ${stamps.length} ${stamps.length === 1 ? "stamp" : "stamps"}` : ""}
          </Text>
        </View>
        <Pressable
          onPress={() => turnTo(addDays(day, 1))}
          disabled={isToday}
          style={({ pressed }) => [styles.arrow, pressed && styles.pressed, isToday && styles.hidden]}
          accessibilityRole="button"
          accessibilityLabel="Next day"
          accessibilityState={{ disabled: isToday }}
        >
          <Ionicons name="chevron-forward" size={22} color={sky.ink} />
        </Pressable>
      </View>

      <View style={[styles.page, { width: pageWidth }]}>
        {error ? (
          <Pressable onPress={load} style={styles.centered} accessibilityRole="button">
            <Text style={styles.empty}>Couldn't open this page. Tap to try again.</Text>
          </Pressable>
        ) : !stamps ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : stamps.length === 0 ? (
          <View style={styles.centered}>
            <Text style={styles.empty}>
              {isToday ? "Finish something and its stamp lands here." : "A blank page. Those are allowed."}
            </Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {stamps.map((stamp) => (
              <View
                key={stamp.id}
                style={{ width: stampWidth }}
                accessible
                accessibilityLabel={`${stamp.title}, ${stamp.verdict ? `${VERDICT_LABEL[stamp.verdict]}, left at` : "done at"} ${clockTime(stamp.at)}`}
              >
                <PostmarkedStamp stamp={stamp} width={stampWidth} />
                <Text style={styles.caption} numberOfLines={2}>
                  {stamp.title}
                </Text>
                <Text style={styles.captionDetail} numberOfLines={2}>
                  {stamp.verdict ? VERDICT_LABEL[stamp.verdict] : clockTime(stamp.at)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {recent.length > 0 && (
        <View style={[styles.summary, { width: pageWidth }]}>
          <Ionicons name="walk-outline" size={18} color={sky.ink} />
          <Text style={[styles.summaryText, { color: sky.ink }]}>
            {recent.length === 1
              ? onTime === 1
                ? "Out the door in time on your first go"
                : "First one's in the album. Fashionably."
              : `Out the door in time for ${onTime} of your last ${recent.length}`}
          </Text>
        </View>
      )}
    </ScrollView>
    </SkyScreen>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  content: {
    alignItems: "center",
    paddingVertical: 16,
    paddingBottom: 32,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  headerText: {
    alignItems: "center",
  },
  arrow: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  hidden: {
    opacity: 0,
  },
  pressed: {
    opacity: 0.5,
  },
  title: {
    fontSize: type.title,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  date: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  page: {
    minHeight: 300,
    backgroundColor: palettes.day.surfaceAlt,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: palettes.day.border,
    padding: PAGE_PADDING,
  },
  centered: {
    flex: 1,
    minHeight: 270,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    fontSize: type.body,
    color: palettes.day.textSecondary,
    textAlign: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: GAP,
    rowGap: 18,
  },
  caption: {
    fontSize: type.caption,
    fontWeight: "600",
    color: palettes.day.textPrimary,
    textAlign: "center",
    marginTop: 6,
  },
  captionDetail: {
    fontSize: type.micro,
    color: palettes.day.textSecondary,
    textAlign: "center",
    marginTop: 1,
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
});
