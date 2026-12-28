import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { TaskAgendaRow } from "../components/AgendaRow";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import { finishedAt, groupArchive } from "../lib/agenda";
import { deleteTask } from "../lib/deleteTask";
import { restoreTask } from "../lib/restoreTask";
import { supabase } from "../lib/supabase";
import { radius, type, type Palette } from "../lib/theme";
import { useStyles } from "../lib/useTheme";
import { configureRemovalAnimation } from "../lib/useCompleteAnimation";
import type { TasksStackParamList } from "../navigation/types";
import type { TaskRow } from "../types/task";
import SkyScreen from "../components/SkyScreen";
import { useSky } from "../lib/SkyContext";
import { skyChip } from "../lib/sky";

type Props = NativeStackScreenProps<TasksStackParamList, "Archive">;

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

// Finished tasks and past events, the latest first. Unticking a task puts it
// back in the list.
export default function ArchiveScreen({ navigation }: Props) {
  const styles = useStyles(makeStyles);
  const { recordUncompletion, undoCount } = useAccomplishments();
  const { sky } = useSky();
  const [rows, setRows] = useState<TaskRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const sections = useMemo(() => groupArchive(rows ?? []), [rows]);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from("tasks")
      .select("*")
      .eq("is_completed", true)
      .order("created_at", { ascending: false });
    setError(fetchError?.message ?? null);
    if (!fetchError) setRows((data ?? []) as TaskRow[]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, undoCount])
  );

  function remove(task: TaskRow) {
    configureRemovalAnimation();
    setRows((prev) => (prev ?? []).filter((t) => t.id !== task.id));
  }

  async function handleRestore(task: TaskRow): Promise<boolean> {
    const restoreError = await restoreTask(task);
    if (restoreError) {
      Alert.alert("Couldn't restore it", restoreError);
      return false;
    }
    remove(task);
    recordUncompletion(task);
    return true;
  }

  async function handleDelete(task: TaskRow) {
    const { deleted, error: deleteError } = await deleteTask(task);
    if (deleteError) Alert.alert("Couldn't delete it", deleteError);
    if (deleted) remove(task);
  }

  if (!rows && !error) {
    return (
      <SkyScreen style={styles.centered}>
        <ActivityIndicator color={sky.ink} />
      </SkyScreen>
    );
  }

  return (
    <SkyScreen>
    <SectionList
      contentContainerStyle={styles.content}
      sections={sections}
      keyExtractor={(task) => task.id}
      stickySectionHeadersEnabled={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={async () => {
            setIsRefreshing(true);
            await load();
            setIsRefreshing(false);
          }}
          tintColor={sky.ink}
        />
      }
      ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : null}
      ListEmptyComponent={error ? null : <Text style={[styles.empty, { color: sky.muted }]}>Finished tasks and past events land here.</Text>}
      renderSectionHeader={({ section }) => (
        <Text style={[styles.sectionTitle, { color: sky.ink }]} accessibilityRole="header">
          {section.title}
        </Text>
      )}
      renderItem={({ item, index, section }) => (
        <View style={[styles.card, index === 0 && styles.cardTop, index === section.data.length - 1 && styles.cardBottom]}>
          <TaskAgendaRow
            task={item}
            meta={formatDate(finishedAt(item))}
            isFirst={index === 0}
            onOpen={() => navigation.navigate("EditTask", { task: item })}
            onToggle={() => handleRestore(item)}
            onDelete={() => handleDelete(item)}
          />
        </View>
      )}
    />
    </SkyScreen>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  centered: {
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  sectionTitle: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.textPrimary,
    marginTop: 8,
    marginBottom: 8,
  },
  // Each month's rows read as one card.
  card: {
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  cardTop: {
    borderTopLeftRadius: radius.medium,
    borderTopRightRadius: radius.medium,
  },
  cardBottom: {
    borderBottomLeftRadius: radius.medium,
    borderBottomRightRadius: radius.medium,
    marginBottom: 12,
  },
  error: {
    ...skyChip(colors),
    color: colors.danger,
    marginBottom: 12,
  },
  empty: {
    fontSize: type.body,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: 40,
  },
});
