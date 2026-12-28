import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import ReminderSheet from "./ReminderSheet";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import {
  createReminderTask,
  fetchLinkedTasks,
  matchTasks,
  reminderLabel,
  removeReminderTask,
} from "../lib/checklistTasks";
import { completeTask, undoCompleteTask } from "../lib/completeTask";
import { parseNotes, serializeNotes, type ChecklistItem } from "../lib/notes";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { TasksStackParamList } from "../navigation/types";
import type { TaskRow } from "../types/task";

// The Notes tab of an item or a calendar event: free-form writing, with a
// checklist under it. Any item can be given a reminder, which makes it a task;
// ticking either one ticks both.
export default function NotesPage({
  value,
  onChange,
  onCommit,
  onFocus,
  onBlur,
  editable = true,
  about,
}: {
  value: string;
  onChange: (value: string) => void;
  // Saves: on leaving a field, and on ticking or removing an item.
  onCommit: (value: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  editable?: boolean;
  // What the notes belong to, for reminders made from them.
  about: { title: string; startsAt: string | null };
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const navigation = useNavigation<NativeStackNavigationProp<TasksStackParamList>>();
  const { text, items } = parseNotes(value);
  // The tasks behind items with reminders. Null until they've been read.
  const { recordCompletion, recordUncompletion } = useAccomplishments();
  const [tasks, setTasks] = useState<Map<string, TaskRow> | null>(null);
  // Which tasks have been looked for, so one not found is known to be gone.
  const [lookedUp, setLookedUp] = useState<ReadonlySet<string>>(new Set());
  // The item being given a reminder.
  const [reminding, setReminding] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // For work that finishes after the notes have changed.
  const latest = useRef(value);
  latest.current = value;
  const save = useRef({ onChange, onCommit });
  save.current = { onChange, onCommit };

  function change(notes: string) {
    save.current.onChange(notes);
    save.current.onCommit(notes);
  }
  const [isTyping, setIsTyping] = useState(false);
  const inputs = useRef<(TextInput | null)[]>([]);
  // The item to put the cursor in once it's on screen.
  const [focusNext, setFocusNext] = useState<number | null>(null);

  useEffect(() => {
    if (focusNext === null) return;
    inputs.current[focusNext]?.focus();
    setFocusNext(null);
  }, [focusNext]);

  const ids = items.flatMap((item) => (item.taskId ? [item.taskId] : [])).join();

  // Read again on coming back, since a task may have been finished or moved
  // elsewhere; the boxes then follow their tasks.
  const loadTasks = useCallback(async () => {
    const wanted = ids ? ids.split(",") : [];
    const found = await fetchLinkedTasks(wanted);
    if (!found) return;
    setTasks(found);
    setLookedUp(new Set(wanted));
    const matched = matchTasks(latest.current, found);
    if (matched !== latest.current) change(matched);
    // `change` only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  useFocusEffect(
    useCallback(() => {
      loadTasks();
    }, [loadTasks])
  );

  const taskFor = (item: ChecklistItem) => (item.taskId ? tasks?.get(item.taskId) : undefined);

  const fieldProps = {
    editable,
    placeholderTextColor: colors.textMuted,
    multiline: true,
    onFocus: () => {
      setIsTyping(true);
      onFocus?.();
    },
    onBlur: () => {
      setIsTyping(false);
      onBlur?.();
      onCommit(value);
    },
  };

  const withItems = (next: ChecklistItem[]) => serializeNotes(text, next);

  // A tap rather than typing, so it's saved straight away.
  const saveItems = (next: ChecklistItem[]) => change(withItems(next));

  function addItem(at: number) {
    onChange(withItems([...items.slice(0, at), { text: "", done: false }, ...items.slice(at)]));
    setFocusNext(at);
  }

  function removeItem(index: number) {
    const task = taskFor(items[index]);
    const remove = () => saveItems(parseNotes(latest.current).items.filter((_, i) => i !== index));
    if (!task || task.is_completed) return remove();
    Alert.alert("Remove its reminder too?", `"${task.title}" is also in your tasks.`, [
      { text: "Keep the task", onPress: remove },
      {
        text: "Delete both",
        style: "destructive",
        onPress: async () => {
          const error = await removeReminderTask(task);
          if (error) Alert.alert("Couldn't delete the task", error);
          else remove();
        },
      },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function toggle(index: number) {
    const item = items[index];
    const task = taskFor(item);
    const done = !(task ? task.is_completed : item.done);
    saveItems(items.map((other, i) => (i === index ? { ...other, done } : other)));
    if (!task) return;
    // Shown at once; the reload below puts it right if saving fails.
    setTasks((prev) => new Map(prev ?? []).set(task.id, { ...task, is_completed: done }));
    let error: string | null;
    if (done) {
      const outcome = await completeTask(task);
      error = outcome.error;
      // No Undo on the toast: unticking the box does that.
      if (outcome.completed) recordCompletion(task);
    } else {
      error = await undoCompleteTask(task, null);
      if (!error) recordUncompletion(task);
    }
    if (error) Alert.alert("Couldn't update the task", error);
    loadTasks();
  }

  async function remind(at: Date) {
    const index = reminding;
    if (index === null) return;
    setIsSaving(true);
    const { task, error } = await createReminderTask(items[index].text.trim(), at, about.title);
    setIsSaving(false);
    setReminding(null);
    if (!task) {
      Alert.alert("Couldn't set the reminder", error ?? "Please try again.");
      return;
    }
    setTasks((prev) => new Map(prev ?? []).set(task.id, task));
    setLookedUp((prev) => new Set(prev).add(task.id));
    const current = parseNotes(latest.current);
    change(
      serializeNotes(
        current.text,
        current.items.map((other, i) => (i === index ? { ...other, taskId: task.id } : other))
      )
    );
  }

  return (
    <View style={styles.page}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextInput
          {...fieldProps}
          style={styles.input}
          value={text}
          onChangeText={(next) => onChange(serializeNotes(next, items))}
          placeholder="Things to bring, a door code, anything to remember"
          textAlignVertical="top"
          accessibilityLabel="Notes"
        />

        <View style={styles.checklist}>
          {items.map((item, i) => {
            const task = taskFor(item);
            const done = task ? task.is_completed : item.done;
            // A link to a task that has since been deleted counts as none.
            const canRemind = !done && !task && (!item.taskId || lookedUp.has(item.taskId)) && item.text.trim() !== "";
            return (
              <View key={i} style={[styles.item, i > 0 && styles.divider]}>
                <Pressable
                  onPress={() => toggle(i)}
                  disabled={!editable}
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done }}
                  accessibilityLabel={item.text || "New item"}
                >
                  <Ionicons
                    name={done ? "checkbox" : "square-outline"}
                    size={22}
                    color={done ? colors.success : colors.textMuted}
                  />
                </Pressable>
                <View style={styles.itemBody}>
                  <TextInput
                    {...fieldProps}
                    ref={(input) => {
                      inputs.current[i] = input;
                    }}
                    style={[styles.itemText, done && styles.itemDone]}
                    value={item.text}
                    onChangeText={(next) =>
                      onChange(withItems(items.map((other, j) => (j === i ? { ...other, text: next } : other))))
                    }
                    placeholder="List item"
                    // Return starts the next item; on an empty one it ends the list.
                    submitBehavior="submit"
                    returnKeyType="next"
                    onSubmitEditing={() => {
                      if (item.text.trim()) addItem(i + 1);
                      else {
                        removeItem(i);
                        Keyboard.dismiss();
                      }
                    }}
                    onKeyPress={(e) => {
                      if (e.nativeEvent.key !== "Backspace" || item.text !== "") return;
                      removeItem(i);
                      if (i > 0) setFocusNext(i - 1);
                    }}
                    accessibilityLabel="List item"
                  />
                  {task && (
                    <Pressable
                      onPress={() => navigation.push("EditTask", { task })}
                      style={styles.reminder}
                      accessibilityRole="link"
                      accessibilityLabel={`${reminderLabel(task)}, open the task`}
                    >
                      <Ionicons name="notifications" size={12} color={colors.accent} />
                      <Text style={styles.reminderText}>{reminderLabel(task)}</Text>
                      <Ionicons name="chevron-forward" size={12} color={colors.accent} />
                    </Pressable>
                  )}
                </View>
                {canRemind && (
                  <Pressable
                    onPress={() => {
                      Keyboard.dismiss();
                      setReminding(i);
                    }}
                    disabled={!editable}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remind me: ${item.text}`}
                  >
                    <Ionicons name="notifications-outline" size={18} color={colors.accent} />
                  </Pressable>
                )}
                <Pressable
                  onPress={() => removeItem(i)}
                  disabled={!editable}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${item.text || "item"}`}
                >
                  <Ionicons name="close" size={16} color={colors.textMuted} />
                </Pressable>
              </View>
            );
          })}
          <Pressable
            onPress={() => addItem(items.length)}
            disabled={!editable}
            style={({ pressed }) => [styles.add, items.length > 0 && styles.divider, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Ionicons name="add" size={20} color={colors.accent} />
            <Text style={styles.addText}>{items.length > 0 ? "Add item" : "Add a checklist"}</Text>
          </Pressable>
        </View>
      </ScrollView>
      {reminding !== null && items[reminding] && (
        <ReminderSheet
          title={items[reminding].text}
          startsAt={about.startsAt}
          isSaving={isSaving}
          onPick={remind}
          onClose={() => setReminding(null)}
        />
      )}
      {isTyping && (
        <Pressable onPress={() => Keyboard.dismiss()} style={styles.done} accessibilityRole="button">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  page: {
    flex: 1,
    padding: 16,
  },
  content: {
    gap: 12,
  },
  input: {
    minHeight: 160,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: type.large,
    lineHeight: 23,
    color: colors.textPrimary,
  },
  checklist: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    paddingHorizontal: 14,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 46,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  itemBody: {
    flex: 1,
  },
  reminder: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingBottom: 8,
    marginTop: -6,
  },
  reminderText: {
    fontSize: type.caption,
    color: colors.accent,
  },
  itemText: {
    paddingVertical: 10,
    fontSize: type.large,
    color: colors.textPrimary,
  },
  itemDone: {
    color: colors.textMuted,
    textDecorationLine: "line-through",
  },
  add: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 46,
  },
  addText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.accent,
  },
  pressed: {
    opacity: 0.6,
  },
  done: {
    alignSelf: "flex-end",
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 22,
    paddingVertical: 8,
    marginTop: 10,
  },
  doneText: {
    color: colors.onSurfaceInverse,
    fontSize: type.body,
    fontWeight: "600",
  },
});
