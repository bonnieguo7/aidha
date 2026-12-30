import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import BarChart, { type Bar } from "../components/BarChart";
import CalendarsCard from "../components/CalendarsCard";
import FreshDeparturesCard from "../components/FreshDeparturesCard";
import GoogleCalendarCard from "../components/GoogleCalendarCard";
import MorningCheckInCard from "../components/MorningCheckInCard";
import PuzzleCard from "../components/PuzzleCard";
import RemovedEventsCard from "../components/RemovedEventsCard";
import SavedPlacesCard from "../components/SavedPlacesCard";
import WeekRecapCard from "../components/WeekRecapCard";
import { monthlyCounts, startOfWeek, weeklyCounts, type PeriodCount } from "../lib/accomplishments";
import { useAuth } from "../lib/AuthContext";
import { confirmSignOut } from "../lib/confirmDelete";
import { countUndatedCompletions, fetchCompletedItems, fetchCompletionTimes } from "../lib/fetchAccomplishments";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import { weekRecap, type WeekRecap } from "../lib/weekRecap";
import WelcomeScreen from "./WelcomeScreen";
import type { TasksStackParamList } from "../navigation/types";
import SkyScreen from "../components/SkyScreen";
import { useSky } from "../lib/SkyContext";
import { skyChip } from "../lib/sky";

type Props = NativeStackScreenProps<TasksStackParamList, "ProfileHome">;

const WEEKS = 8;
const MONTHS = 6;

interface History {
  weeks: PeriodCount[];
  months: PeriodCount[];
  undated: number;
  recap: WeekRecap;
}

const tasksText = (n: number) => `${n} done`;
const shortDate = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });

function weekName(week: PeriodCount, isCurrent: boolean): string {
  return isCurrent ? "This week" : `Week of ${shortDate(week.start)}`;
}

function monthName(month: PeriodCount, isCurrent: boolean): string {
  if (isCurrent) return "This month";
  const sameYear = month.start.getFullYear() === new Date().getFullYear();
  return month.start.toLocaleDateString(undefined, { month: "long", ...(sameYear ? {} : { year: "numeric" }) });
}

// The user's account, plus how many tasks they've checked off and habit
// check-ins they've made each week and each month. Events aren't counted - they archive themselves once their time
// passes, so there's no telling whether the user actually went.
export default function ProfileScreen({ navigation }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { session, signOut } = useAuth();
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Null = the current period (the last bar), so it follows along as time moves.
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const loadId = useRef(0);
  const [reloadToken, setReloadToken] = useState(0);
  const [showHistory, setShowHistory] = useState(false);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    const now = new Date();
    const weeks = weeklyCounts([], now, WEEKS);
    const months = monthlyCounts([], now, MONTHS);
    // One query covering whichever window reaches further back.
    const since = new Date(Math.min(weeks[0].start.getTime(), months[0].start.getTime()));

    const monday = startOfWeek(now);
    const nextMonday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7);
    const [times, undated, items] = await Promise.all([
      fetchCompletionTimes(since),
      countUndatedCompletions(),
      fetchCompletedItems(monday, nextMonday),
    ]);
    if (id !== loadId.current) return;
    if (!times || !items) {
      setError("Couldn't load your progress. Pull down to try again.");
      return;
    }
    setError(null);
    setHistory({
      weeks: weeklyCounts(times, now, WEEKS),
      months: monthlyCounts(times, now, MONTHS),
      undated: undated ?? 0,
      recap: weekRecap(items, times, now),
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    setReloadToken((n) => n + 1);
    await load();
    setIsRefreshing(false);
  }

  const email = session?.user.email ?? "";

  const [previewWelcome, setPreviewWelcome] = useState(false);
  const { sky } = useSky();

  async function handleSignOut() {
    if (await confirmSignOut()) signOut();
  }

  function showTasks(title: string, period: PeriodCount) {
    navigation.navigate("CompletedTasks", {
      title,
      start: period.start.toISOString(),
      end: period.end.toISOString(),
    });
  }

  return (
    <SkyScreen>
    <ScrollView
      contentContainerStyle={styles.content}
      // For naming a new place, near the bottom.
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={sky.ink} />}
    >
      <View style={styles.identity}>
        <View style={styles.avatar}>
          <Ionicons name="person-outline" size={24} color={colors.accent} />
        </View>
        <View style={styles.identityText}>
          <Text style={styles.signedInAs}>Signed in as</Text>
          <Text style={styles.email} numberOfLines={1}>
            {email}
          </Text>
        </View>
      </View>

      <Text style={[styles.sectionTitle, { color: sky.ink }]}>Your week</Text>

      {error && (
        <Pressable onPress={handleRefresh} accessibilityRole="button">
          <Text style={styles.error}>{error}</Text>
        </Pressable>
      )}

      {!history ? (
        !error && (
          <View style={styles.loading}>
            <ActivityIndicator color={sky.ink} />
          </View>
        )
      ) : (
        <>
          <WeekRecapCard recap={history.recap} onSeeAll={() => showTasks("This week", history.weeks[WEEKS - 1])} />

          <Pressable
            onPress={() => setShowHistory((shown) => !shown)}
            style={styles.historyToggle}
            accessibilityRole="button"
            accessibilityState={{ expanded: showHistory }}
          >
            <Text style={styles.seeTasksText}>{showHistory ? "Hide history" : "See history"}</Text>
            <Ionicons name={showHistory ? "chevron-up" : "chevron-down"} size={16} color={colors.accent} />
          </Pressable>

          {showHistory && (
            <>
              <HistoryCard
                title="Weekly"
                periods={history.weeks}
                selected={selectedWeek ?? WEEKS - 1}
                onSelect={(i) => setSelectedWeek(i === WEEKS - 1 ? null : i)}
                name={weekName}
                onShowTasks={showTasks}
                axisLabel={(p) => `${p.start.getMonth() + 1}/${p.start.getDate()}`}
              />
              <HistoryCard
                title="Monthly"
                periods={history.months}
                selected={selectedMonth ?? MONTHS - 1}
                onSelect={(i) => setSelectedMonth(i === MONTHS - 1 ? null : i)}
                name={monthName}
                onShowTasks={showTasks}
                axisLabel={(p) => p.start.toLocaleDateString(undefined, { month: "short" })}
              />
              {history.undated > 0 && (
                <Text style={[styles.footnote, { color: sky.muted }]}>
                  {history.undated === 1
                    ? "1 task you completed earlier isn't shown - Aidha didn't record when it was done."
                    : `${history.undated} tasks you completed earlier aren't shown - Aidha didn't record when they were done.`}
                </Text>
              )}
            </>
          )}
        </>
      )}

      <Pressable
        onPress={() => navigation.navigate("Archive")}
        style={({ pressed }) => [styles.card, styles.linkRow, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Ionicons name="archive-outline" size={22} color={colors.accent} />
        <View style={styles.cardHeaderText}>
          <Text style={styles.cardTitle}>Archive</Text>
          <Text style={styles.readout}>Finished tasks and past events</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
      </Pressable>

      <Text style={[styles.sectionTitle, { color: sky.ink }]}>Monthly puzzle</Text>
      <PuzzleCard onOpen={() => navigation.navigate("Passport")} />

      {session && (
        <>
          <Text style={[styles.sectionTitle, { color: sky.ink }]}>Check-ins</Text>
          <MorningCheckInCard userId={session.user.id} reloadToken={reloadToken} />
        </>
      )}

      <Text style={[styles.sectionTitle, { color: sky.ink }]}>Calendars</Text>
      <CalendarsCard />
      <View style={styles.cardGap} />
      <GoogleCalendarCard />
      <RemovedEventsCard />

      <FreshDeparturesCard titleStyle={[styles.sectionTitle, { color: sky.ink }]} />

      <Text style={[styles.sectionTitle, { color: sky.ink }]}>Places</Text>
      <SavedPlacesCard />

      {/* Only while developing: the welcome otherwise shows just once, to new accounts. */}
      {__DEV__ && (
        <>
          <Pressable onPress={() => setPreviewWelcome(true)} style={styles.signOut} accessibilityRole="button">
            <Text style={styles.signOutText}>Preview welcome screens</Text>
          </Pressable>
          <Modal visible={previewWelcome} animationType="slide">
            {previewWelcome && <WelcomeScreen onDone={() => setPreviewWelcome(false)} />}
          </Modal>
        </>
      )}

      <Pressable
        onPress={handleSignOut}
        style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
    </SkyScreen>
  );
}

function HistoryCard({
  title,
  periods,
  selected,
  onSelect,
  name,
  onShowTasks,
  axisLabel,
}: {
  title: string;
  periods: PeriodCount[];
  selected: number;
  onSelect: (index: number) => void;
  name: (period: PeriodCount, isCurrent: boolean) => string;
  onShowTasks: (title: string, period: PeriodCount) => void;
  axisLabel: (period: PeriodCount) => string;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const last = periods.length - 1;
  const bars: Bar[] = useMemo(
    () =>
      periods.map((p, i) => ({
        key: p.start.toISOString(),
        label: axisLabel(p),
        value: p.count,
        accessibilityLabel: `${name(p, i === last)}: ${tasksText(p.count)}`,
      })),
    // name/axisLabel are stable module-level functions or inline lambdas over
    // nothing; the bars only change with the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [periods, last]
  );
  const current = periods[selected];
  const currentName = name(current, selected === last);

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardHeaderText}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.readout}>
            {currentName} · <Text style={styles.readoutValue}>{tasksText(current.count)}</Text>
          </Text>
        </View>
        {current.count > 0 && (
          <Pressable
            onPress={() => onShowTasks(currentName, current)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`See what you did: ${currentName}`}
            style={({ pressed }) => [styles.seeTasks, pressed && styles.pressed]}
          >
            <Text style={styles.seeTasksText}>See all</Text>
            <Ionicons name="chevron-forward" size={14} color={colors.accent} />
          </Pressable>
        )}
      </View>
      <BarChart bars={bars} selectedIndex={selected} onSelect={onSelect} />
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  identityText: {
    flex: 1,
  },
  signedInAs: {
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  email: {
    fontSize: type.large,
    fontWeight: "600",
    color: colors.textPrimary,
    marginTop: 2,
  },
  cardGap: {
    height: 10,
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
  historyToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 18,
    marginTop: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
  },
  loading: {
    paddingVertical: 40,
  },
  error: {
    ...skyChip(colors),
    color: colors.danger,
    fontSize: type.body,
    marginBottom: 12,
  },
  pressed: {
    opacity: 0.6,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginTop: 12,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  cardHeaderText: {
    flex: 1,
  },
  seeTasks: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 2,
  },
  seeTasksText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
  cardTitle: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  readout: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  readoutValue: {
    color: colors.textPrimary,
    fontWeight: "600",
  },
  signOut: {
    alignSelf: "center",
    paddingVertical: 12,
    paddingHorizontal: 24,
    marginTop: 20,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
  },
  signOutText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.danger,
  },
  footnote: {
    fontSize: type.caption,
    color: colors.textMuted,
    marginTop: 16,
    lineHeight: 17,
  },
});
