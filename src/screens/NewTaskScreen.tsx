import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation, useRoute, type NavigationProp, type ParamListBase } from "@react-navigation/native";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { setUpArrival } from "../lib/arrivals";
import { useAccomplishments } from "../lib/AccomplishmentsContext";
import { useAuth } from "../lib/AuthContext";
import {
  addMessage,
  closeAbandoned,
  mergeHistory,
  pausedBetween,
  referencedTaskIds,
  requestStart,
  savedNote,
  sittingStart,
  stampLabel,
  toTurns,
  type ChatMessage,
} from "../lib/chatHistory";
import { loadChatHistory, saveChatHistory } from "../lib/chatHistoryStore";
import { applyChanges, describeChange, loadChatSnapshot, type ChangeLine, type ChatChange, type ChatSnapshot } from "../lib/chatChanges";
import { wantsLeavingBy } from "../lib/leavingBy";
import { localIsoNow, localNaiveToUtcIso } from "../lib/localDatetime";
import { getCurrentUserLocation } from "../lib/locationPermission";
import { canSaveManualTask, createBlankTask, createTaskOn, finalizeManualTask } from "../lib/manualTask";
import type { NewTabParams } from "../lib/openManualForm";
import { fetchNearbyPlaces, mergeLocationOptions, type ReplyOption } from "../lib/placeSuggestions";
import { effectivePriority } from "../lib/priority";
import { fetchRecentLocations } from "../lib/recentLocations";
import { refreshHabitReminders } from "../lib/habitReminders";
import { findPlace, shouldResolvePlace, withPlace, type PlaceMatch } from "../lib/resolvePlace";
import { fetchSavedPlaces, findSavedPlace, savedPlaceLabel, type SavedPlace } from "../lib/savedPlaces";
import { updateDepartureForTask } from "../lib/scheduleDeparture";
import { supabase } from "../lib/supabase";
import { syncDueNotification } from "../lib/syncDueNotification";
import { colors, radius, type } from "../lib/theme";
import type { ParsedTask, ParseTaskResponse, TaskRow } from "../types/task";
import ArrivalReminder from "../components/ArrivalReminder";
import ChangesCard from "../components/ChangesCard";
import ChatSummary from "../components/ChatSummary";
import CheckInPanel from "../components/CheckInPanel";
import TaskCard from "../components/TaskCard";
import PendingTaskFields from "../components/PendingTaskFields";
import PlaceMatchPicker from "../components/PlaceMatchPicker";

const OPENING_QUESTION = "What's on your mind?";
const CONFIRMATION_MESSAGE = "Got it, here's what I've got:";

function AssistantBubble({ children }: { children: React.ReactNode }) {
  return (
    <View style={[styles.bubble, styles.bubbleAssistant]}>{children}</View>
  );
}

export default function NewTaskScreen() {
  const { session } = useAuth();
  // This tab sits beside the Today/Tasks stacks rather than inside one, so
  // reaching a task's detail screen is a cross-navigator call (see openSavedTask).
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  // Kept on the phone between visits.
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    loadChatHistory(userId).then((stored) => {
      // Only a fresh start closes what was left unfinished.
      setMessages((onScreen) => {
        const merged = mergeHistory(stored, onScreen);
        return onScreen.length === 0 ? closeAbandoned(merged) : merged;
      });
      setIsLoaded(true);
    });
  }, [userId]);
  useEffect(() => {
    if (userId && isLoaded) saveChatHistory(userId, messages);
  }, [userId, isLoaded, messages]);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [result, setResult] = useState<ParsedTask | null>(null);
  // The real places found for the result's location, and which one to use
  // (-1 keeps what the user typed).
  // `query` is what they were found for.
  const [places, setPlaces] = useState<{ query: string | null; matches: PlaceMatch[]; selected: number }>({
    query: null,
    matches: [],
    selected: -1,
  });
  const [error, setError] = useState<string | null>(null);
  // Likely answers the model offered for its latest question, shown as
  // tappable buttons above the input bar. Purely a shortcut - the text field
  // is always available for a different answer.
  const [suggestions, setSuggestions] = useState<ReplyOption[]>([]);
  // While nearby places for a "Where is it?" question are being looked up.
  const [isFindingPlaces, setIsFindingPlaces] = useState(false);
  // Bumped with every new question, so a slow place lookup for an earlier one
  // can't replace the current question's answers.
  const questionId = useRef(0);
  // The user's usual places, offered as the answer buttons whenever the model
  // asks where something is. Kept on the device - never sent to the model.
  const [recentLocations, setRecentLocations] = useState<string[]>([]);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const usualLocations = [...savedPlaces.map((p) => savedPlaceLabel(p.name)), ...recentLocations];
  // Changes to existing items the AI proposed, waiting for Confirm.
  const [pending, setPending] = useState<{ changes: ChatChange[]; lines: ChangeLine[]; snapshot: ChatSnapshot } | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  // Where today's sitting starts in the scroll, below the earlier history.
  const anchorY = useRef(0);
  const showAnchor = useRef(false);
  const chatScroll = useRef<ScrollView>(null);
  // What's needed to scroll back to the last chat from the bottom.
  const lastChatY = useRef(0);
  const scrollY = useRef(0);
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);
  const [isScrollable, setIsScrollable] = useState(false);
  // Bumped when the chat changes something, so the summary rebuilds.
  const [summaryToken, setSummaryToken] = useState(0);
  const { recordCompletion, recordCheckin, refresh: refreshAccomplishments } = useAccomplishments();

  useFocusEffect(
    useCallback(() => {
      fetchRecentLocations().then(setRecentLocations);
      fetchSavedPlaces()
        .then((places) => places && setSavedPlaces(places))
        .catch(() => {});
    }, [])
  );
  // Whether the pending task's field editor is open beneath its card - toggled
  // by the pencil icon beside the card, independent of confirming/saving it.
  const [isEditingResult, setIsEditingResult] = useState(false);
  // Manual mode: the user fills in the fields themselves instead of chatting.
  const [isManual, setIsManual] = useState(false);
  const [manualTask, setManualTask] = useState<ParsedTask>(createBlankTask);
  // The tab the form was opened from, to go back to; null when it was the chat.
  const [manualFrom, setManualFrom] = useState<"Today" | "Tasks" | null>(null);

  // Set when a check-in notification or another tab's Add button opened this one.
  const params = useRoute().params as NewTabParams | undefined;
  const [showCheckIn, setShowCheckIn] = useState(false);
  useEffect(() => {
    if (!params?.at) return;
    if (params.open === "manual") {
      setManualFrom(params.from);
      // One that's already started is picked up again rather than lost.
      if (!isManual || !manualTask.title.trim()) {
        setManualTask(params.day ? createTaskOn(new Date(params.day), new Date()) : createBlankTask());
      }
      setIsManual(true);
      return;
    }
    resetScreen();
    showAnchor.current = true;
    setShowCheckIn(params.open === "checkin");
    // Runs once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params?.at]);

  // A location the user chose on the search screen, which isn't second-guessed.
  const [pickedPlace, setPickedPlace] = useState<string | null>(null);
  // Look up the actual place whenever the result's location changes.
  const typedPlace =
    result?.location &&
    result.location.raw_text !== pickedPlace &&
    !findSavedPlace(result.location.raw_text, savedPlaces) &&
    shouldResolvePlace(result.location)
      ? result.location.raw_text
      : null;
  useEffect(() => {
    setPlaces({ query: null, matches: [], selected: -1 });
    if (!typedPlace) return;
    let current = true;
    findPlace(typedPlace)
      .catch(() => [])
      .then((matches) => {
        if (current) setPlaces({ query: typedPlace, matches, selected: matches.length > 0 ? 0 : -1 });
      });
    return () => {
      current = false;
    };
  }, [typedPlace]);
  const isFindingPlace = typedPlace !== null && places.query !== typedPlace;
  const chosenPlace = (!isFindingPlace && places.matches[places.selected]) || null;
  // What's shown and saved: the result with the found place as its location.
  const shownResult = result ? withPlace(result, chosenPlace) : null;

  // Edits are made to what's shown; an untouched location keeps the user's
  // words underneath, so it isn't searched for all over again.
  function handleResultEdit(updated: ParsedTask) {
    const untouched = updated.location?.raw_text === shownResult?.location?.raw_text;
    setResult(untouched && result ? { ...updated, location: result.location } : updated);
  }

  // Shared by both a typed reply and a tapped suggestion - either way, the
  // new turn already has its content decided by the caller, this just sends
  // the updated conversation and handles whatever comes back.
  async function sendMessages(nextMessages: ChatMessage[]) {
    const reply = (content: string, extra: Partial<ChatMessage> = {}) =>
      setMessages(addMessage(nextMessages, { role: "assistant", content, ...extra }));
    showAnchor.current = false;
    setError(null);
    setSuggestions([]);
    setIsFindingPlaces(false);
    const thisQuestion = ++questionId.current;
    setPending(null);
    setIsSending(true);

    try {
      // What the user already has, so a reply can act on it ("paid rent"). If
      // it can't be loaded the chat still creates new things.
      const snapshot = await loadChatSnapshot(referencedTaskIds(nextMessages)).catch(() => null);
      const refs = new Map(snapshot ? [...snapshot.tasks].map(([ref, task]) => [task.id, ref]) : []);
      const { turns, openFrom } = toTurns(nextMessages, (id) => refs.get(id), new Date());
      const { data, error: fnError } = await supabase.functions.invoke("parse-task", {
        body: {
          messages: turns,
          open_from: openFrom,
          current_datetime: localIsoNow(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...(snapshot ? { context: snapshot.context } : {}),
        },
      });

      if (fnError) throw fnError;
      // The chat was cleared or discarded while this was on its way.
      if (thisQuestion !== questionId.current) return;
      const response = data as ParseTaskResponse;

      if (response.type === "question") {
        if (response.topic === "location") {
          // For "where is it?", the model's own list is ignored so it can't put
          // an invented place on a button. Instead: the user's usual places
          // right away, then - when the model said what kind of place it is
          // ("Amtrak station") - the real ones nearest the user, looked up on
          // Google, ahead of them.
          setSuggestions(mergeLocationOptions([], usualLocations));
          if (response.placeQuery) {
            setIsFindingPlaces(true);
            fetchNearbyPlaces(response.placeQuery, response.placeType).then((places) => {
              if (thisQuestion !== questionId.current) return;
              setIsFindingPlaces(false);
              setSuggestions(mergeLocationOptions(places, usualLocations));
            });
          }
        } else {
          setSuggestions((response.suggestions ?? []).map((text) => ({ text })));
        }
        reply(response.question);
      } else if (response.type === "changes") {
        const now = new Date();
        const usable = snapshot ? response.changes.filter((c) => describeChange(c, snapshot, now)) : [];
        if (!snapshot || usable.length === 0) {
          reply("I couldn't match that to anything on your list.");
        } else {
          setPending({ changes: usable, lines: usable.map((c) => describeChange(c, snapshot, now)!), snapshot });
          reply("Here's what I'll change:", { proposal: true });
        }
      } else {
        setResult(response.data);
      }
    } catch (err) {
      if (thisQuestion === questionId.current) setError(err instanceof Error ? err.message : "Failed to parse task.");
    } finally {
      setIsSending(false);
    }
  }

  function handleSend() {
    if (!draft.trim()) return;
    const nextMessages = addMessage(messages, { role: "user", content: draft.trim() });
    setMessages(nextMessages);
    setDraft("");
    sendMessages(nextMessages);
  }

  function handleSuggestionSelect(suggestion: string) {
    questionId.current += 1;
    setIsFindingPlaces(false);
    const nextMessages = addMessage(messages, { role: "user", content: suggestion });
    setMessages(nextMessages);
    setDraft("");
    sendMessages(nextMessages);
  }

  // Closes off a proposed change with a reply from Aidha.
  function finishChanges(reply: string, taskIds: string[] = []) {
    setPending(null);
    setMessages((prev) => addMessage(prev, { role: "assistant", content: reply, closes: true, taskIds }));
  }

  async function handleConfirmChanges() {
    if (!pending || isApplying) return;
    setIsApplying(true);
    const outcome = await applyChanges(pending.changes, pending.snapshot, new Date());
    setIsApplying(false);
    outcome.completedTasks.forEach((task) => recordCompletion(task));
    for (const checkin of outcome.checkins) {
      if (checkin.today) recordCheckin(checkin.habit, checkin.progress);
      else refreshAccomplishments();
    }
    setSummaryToken((n) => n + 1);
    const changed = pending.changes.flatMap((c) => pending.snapshot.tasks.get(c.ref)?.id ?? []);
    finishChanges([...outcome.done, ...outcome.failed].join("\n") || "Nothing needed changing.", changed);
  }

  // Saves a finished task and sets up its reminders. Shared by the AI chat flow
  // and the manual form, so a hand-built task gets exactly the same "at the
  // time" and "leaving by" reminders. Returns the saved row (as it stands after
  // the reminders were set up, so it already has its leaving-by time), or null
  // if it couldn't be saved.
  async function saveTask(task: ParsedTask, rawInput: string, place: PlaceMatch | null = null): Promise<TaskRow | null> {
    if (!session) return null;
    setIsSaving(true);
    setError(null);

    const { data: inserted, error: insertError } = await supabase
      .from("tasks")
      .insert({
        user_id: session.user.id,
        raw_input: rawInput,
        type: task.type,
        title: task.title,
        datetime: task.datetime ? localNaiveToUtcIso(task.datetime) : null,
        date_certainty: task.date_certainty,
        location_raw_text: task.location?.raw_text ?? null,
        location_place_type: task.location?.place_type ?? null,
        // A found place comes with its address and position.
        ...(place ? { resolved_address: place.address, latitude: place.latitude, longitude: place.longitude } : {}),
        ...(task.location && task.remind_on_arrival ? { remind_on_arrival: true } : {}),
        recurring_frequency: task.recurring?.frequency ?? null,
        recurring_detail: task.recurring?.interval_detail ?? null,
        priority: effectivePriority(task),
        requires_downtime: task.requires_downtime,
        duration_minutes: task.duration_minutes,
        notes: task.notes?.trim() || null,
      })
      .select()
      .single();

    if (insertError) {
      setIsSaving(false);
      setError(insertError.message);
      return null;
    }

    let saved = inserted as TaskRow;

    // Independent of the location-based "leaving by" reminder below - this one
    // just fires at the task/event's own time, so it applies whenever there's
    // a datetime at all, location or not.
    if (task.datetime) {
      saved = await syncDueNotification(saved);
    }

    // A location + time is exactly what a "leaving by" reminder needs - compute
    // and schedule it now rather than waiting for the user to open the task again.
    let departureSkipped = false;
    if (wantsLeavingBy(saved)) {
      const userLocation = await getCurrentUserLocation();
      if (userLocation) {
        saved = await updateDepartureForTask(saved, userLocation);
      } else {
        // Permission denied or the device couldn't get a fix - the task still
        // saves fine, but silently skipping this without telling the user
        // means the "leaving by" reminder just never shows up with no
        // explanation. Surface it now, and point at the retry path.
        departureSkipped = true;
      }
    }

    if (saved.remind_on_arrival) await setUpArrival();

    setIsSaving(false);
    // A new task changes what the day's check-ins should say.
    refreshHabitReminders();
    Alert.alert(
      "Saved",
      departureSkipped
        ? "Task saved. Couldn't access your location, so a \"leaving by\" reminder wasn't set up - enable location access and retry from the task's edit screen."
        : "Task saved successfully."
    );
    return saved;
  }

  // Opens the saved task's detail screen. It lives in the Tasks tab's stack
  // (initial: false keeps the Tasks list underneath, so Back returns to the list
  // with the new task in it). The reset above means coming back to this tab
  // later starts a fresh conversation.
  function openSavedTask(task: TaskRow) {
    navigation.navigate("Tasks", { screen: "EditTask", params: { task }, initial: false });
  }

  // Drops whatever is half done. The conversation itself stays.
  function clearDraft() {
    setPending(null);
    setResult(null);
    setPickedPlace(null);
    setDraft("");
    setError(null);
    setSuggestions([]);
    setIsFindingPlaces(false);
    questionId.current += 1;
    setIsEditingResult(false);
    setIsManual(false);
    setManualTask(createBlankTask());
  }

  function resetScreen() {
    setShowCheckIn(false);
    clearDraft();
    setMessages((prev) => closeAbandoned(prev));
  }

  function noteSaved(task: TaskRow) {
    setMessages((prev) => addMessage(prev, { role: "assistant", content: savedNote(task), closes: true, taskIds: [task.id] }));
  }

  function confirmClearChat() {
    Alert.alert("Clear chat?", "Your tasks and events stay. Only the conversation is removed.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: () => {
          setShowCheckIn(false);
          clearDraft();
          setMessages([]);
        },
      },
    ]);
  }

  const canClear = messages.length > 0 && !isSaving && !isApplying && !isManual;
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: isManual ? "New task or event" : "Ask Aidha",
      headerRight: canClear
        ? () => (
            <Pressable onPress={confirmClearChat} hitSlop={8} style={styles.clearButton} accessibilityRole="button">
              <Text style={styles.clearText}>Clear chat</Text>
            </Pressable>
          )
        : undefined,
    });
    // confirmClearChat only uses setters and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, canClear, isManual]);

  // What the request in progress began with, or null if there's none.
  function openRequest(now: Date): string | null {
    return messages.slice(requestStart(messages, now)).find((m) => m.role === "user")?.content ?? null;
  }

  async function handleSave() {
    if (!shownResult || isFindingPlace) return;
    const last = messages[messages.length - 1];
    const firstMessage = (last && openRequest(new Date(last.at))) ?? shownResult.title;
    const saved = await saveTask(shownResult, firstMessage, chosenPlace);
    if (saved) {
      clearDraft();
      noteSaved(saved);
      openSavedTask(saved);
    }
  }

  // Switches from the chat to the form, bringing along what was typed. The chat
  // is left as it is, so Cancel goes back to it.
  function openManualFromChat() {
    const typed = draft.trim() || (pending ? null : openRequest(new Date()));
    setManualFrom(null);
    setManualTask({ ...createBlankTask(), title: typed ?? "" });
    setIsManual(true);
  }

  function closeManual() {
    setIsManual(false);
    setManualTask(createBlankTask());
    if (manualFrom) navigation.navigate(manualFrom);
  }

  async function handleSaveManual() {
    if (!canSaveManualTask(manualTask)) return;
    const task = finalizeManualTask(manualTask);
    // There's no message to record as the original input, so the title stands in.
    const saved = await saveTask(task, task.title);
    if (!saved) return;
    if (!manualFrom && !pending) {
      // The form took over from whatever was being asked for in the chat.
      clearDraft();
      noteSaved(saved);
    } else {
      // Anything unfinished in the chat is about something else, so it stays,
      // and a note about this one would only interrupt it.
      if (!pending && !result && openRequest(new Date()) === null) noteSaved(saved);
    }
    closeManual();
    if (!manualFrom) openSavedTask(saved);
  }

  function handleStartOver() {
    clearDraft();
    setMessages((prev) => addMessage(prev, { role: "assistant", content: "Okay, I dropped that one.", closes: true }));
  }

  const showSuggestions = (suggestions.length > 0 || isFindingPlaces) && !isSending;

  // Earlier sittings are above the summary; this one carries on below it.
  const now = new Date();
  const split = sittingStart(messages, now);
  const earlier = messages.slice(0, split);
  const current = messages.slice(split);
  const startsSitting = (i: number) => i === 0 || pausedBetween(earlier[i - 1], earlier[i]);
  const lastChat = earlier.reduce((start, _, i) => (startsSitting(i) ? i : start), 0);
  const inProgress = current.length > 0 || Boolean(result) || Boolean(pending) || isSending;

  function settleScroll() {
    if (messages.length === 0) return;
    // A check-in can be long, so it's shown from its top.
    if (showCheckIn && showAnchor.current) chatScroll.current?.scrollTo({ y: anchorY.current, animated: false });
    else chatScroll.current?.scrollToEnd({ animated: true });
  }

  function handleChatResize() {
    setIsScrollable(contentHeight.current > viewportHeight.current + 1);
    settleScroll();
  }

  // Goes to the top of the last chat, or most of a screen up when that chat is
  // short enough to be in view already.
  function showEarlier() {
    const pageUp = scrollY.current - viewportHeight.current * 0.8;
    chatScroll.current?.scrollTo({ y: Math.max(0, Math.min(lastChatY.current - 8, pageUp)), animated: true });
  }

  function bubble(message: ChatMessage) {
    return message.role === "user" ? (
      <View style={[styles.bubble, styles.bubbleUser]}>
        <Text style={styles.bubbleTextUser}>{message.content}</Text>
      </View>
    ) : (
      <AssistantBubble>
        <Text style={styles.bubbleTextAssistant}>{message.content}</Text>
      </AssistantBubble>
    );
  }

  if (isManual) {
    return (
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <ScrollView contentContainerStyle={styles.chatContent} keyboardShouldPersistTaps="handled">
          <TextInput
            style={styles.manualTitleInput}
            placeholder="What do you need to do?"
            placeholderTextColor={colors.textMuted}
            value={manualTask.title}
            onChangeText={(title) => setManualTask((prev) => ({ ...prev, title }))}
            autoFocus
            multiline
          />
          <View style={styles.editorWrap}>
            <PendingTaskFields
              task={manualTask}
              onChange={setManualTask}
              hideTitle
            />
          </View>
          {error && <Text style={styles.error}>{error}</Text>}
        </ScrollView>

        <View style={styles.manualActionsBar}>
          <Pressable accessibilityRole="button" onPress={closeManual} disabled={isSaving} hitSlop={12}>
            <Text style={styles.secondaryButtonText}>Cancel</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={handleSaveManual}
            disabled={isSaving || !canSaveManualTask(manualTask)}
            style={[
              styles.manualSaveButton,
              (isSaving || !canSaveManualTask(manualTask)) && styles.buttonDisabled,
            ]}
          >
            {isSaving ? (
              <ActivityIndicator color={colors.onSurfaceInverse} size="small" />
            ) : (
              <Text style={styles.manualSaveButtonText}>Save</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <View style={styles.pinned}>
        <ChatSummary key={params?.at} reloadToken={summaryToken} startOpen={params?.open === "debrief"} />
      </View>
      <ScrollView
        ref={chatScroll}
        contentContainerStyle={styles.chatContent}
        keyboardShouldPersistTaps="handled"
        // Keeps the newest reply in view, including when the summary or the
        // keyboard takes up room.
        onContentSizeChange={(_, height) => {
          contentHeight.current = height;
          handleChatResize();
        }}
        onLayout={(event) => {
          viewportHeight.current = event.nativeEvent.layout.height;
          handleChatResize();
        }}
        onScroll={(event) => {
          scrollY.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
      >
        {earlier.map((message, index) => (
          <View
            key={`${message.at}${message.role}`}
            onLayout={
              index === lastChat
                ? (event) => {
                    lastChatY.current = event.nativeEvent.layout.y;
                  }
                : undefined
            }
          >
            {startsSitting(index) && (
              <Text style={styles.stamp}>{stampLabel(message.at, now)}</Text>
            )}
            {bubble(message)}
          </View>
        ))}

        <View
          onLayout={(event) => {
            anchorY.current = Math.max(0, event.nativeEvent.layout.y - 8);
            settleScroll();
          }}
        />
        {earlier.length > 0 && isScrollable && (
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Scrolls up to your last chat"
            onPress={showEarlier}
            style={({ pressed }) => [styles.earlierButton, pressed && styles.buttonDisabled]}
          >
            <Ionicons name="arrow-up" size={14} color={colors.accent} />
            <Text style={styles.manualEntryText}>Earlier messages</Text>
          </Pressable>
        )}
        {showCheckIn && <CheckInPanel key={summaryToken} />}

        <AssistantBubble>
          <Text style={styles.bubbleTextAssistant}>{OPENING_QUESTION}</Text>
        </AssistantBubble>

        {!inProgress && (
          // Habits have their own tab, so the chat stays about tasks and events.
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate("Habits", { screen: "NewHabit", initial: false })}
            style={styles.habitHint}
            hitSlop={8}
          >
            <Ionicons name="flame-outline" size={16} color={colors.textSecondary} />
            <Text style={styles.habitHintText}>
              Building a habit? <Text style={styles.habitHintLink}>Start one in Habits</Text>
            </Text>
          </Pressable>
        )}

        {current.map((message) => (
          <View key={`${message.at}${message.role}`}>{bubble(message)}</View>
        ))}

        {isSending && (
          <AssistantBubble>
            <ActivityIndicator size="small" color={colors.textSecondary} />
          </AssistantBubble>
        )}

        {pending && !isSending && (
          <ChangesCard
            lines={pending.lines}
            busy={isApplying}
            onConfirm={handleConfirmChanges}
            onCancel={() => finishChanges("Okay, I left things as they were.")}
          />
        )}

        {result && (
          <View style={styles.resultSection}>
            <View style={styles.introRow}>
              <View style={[styles.bubble, styles.bubbleAssistant, styles.resultBubble]}>
                <Text style={styles.bubbleTextAssistant}>{result.confirmation_note ?? CONFIRMATION_MESSAGE}</Text>
                {!isEditingResult && (
                  <View style={styles.cardWrap}>
                    <TaskCard task={shownResult!} />
                  </View>
                )}
                {!isEditingResult && shownResult?.location && shownResult.remind_on_arrival && !isFindingPlace && (
                  <ArrivalReminder
                    isOn
                    onChange={(remind_on_arrival) => handleResultEdit({ ...shownResult, remind_on_arrival })}
                    text={shownResult.location.raw_text}
                    placeType={shownResult.location.place_type}
                    onChoosePlace={() => setIsEditingResult(true)}
                  />
                )}
                {!isEditingResult && typedPlace && (
                  <PlaceMatchPicker
                    typed={typedPlace}
                    finding={isFindingPlace}
                    matches={places.matches}
                    selected={places.selected}
                    onSelect={(selected) => setPlaces((prev) => ({ ...prev, selected }))}
                  />
                )}
              </View>
              <View style={styles.cardActionsColumn}>
                <Pressable
                  onPress={() => setIsEditingResult((prev) => !prev)}
                  style={styles.cardActionButton}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={isEditingResult ? "Close editing" : "Edit details"}
                >
                  <Ionicons
                    name={isEditingResult ? "close-outline" : "pencil-outline"}
                    size={16}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>
            </View>

            {isEditingResult && (
              <View style={styles.editorWrap}>
                <PendingTaskFields task={shownResult!} onChange={handleResultEdit} onPlacePicked={setPickedPlace} />
              </View>
            )}
          </View>
        )}

        {error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>

      {result ? (
        <View style={styles.actionsBar}>
          <Pressable
            onPress={handleSave}
            disabled={isSaving || isFindingPlace}
            style={[styles.saveButton, (isSaving || isFindingPlace) && styles.buttonDisabled]}
            accessibilityRole="button"
          >
            {isSaving ? (
              <ActivityIndicator color={colors.onSurfaceInverse} size="small" />
            ) : (
              <Text style={styles.manualSaveButtonText}>
                {isFindingPlace ? "Finding the place…" : `Save ${result.type}`}
              </Text>
            )}
          </Pressable>
          <Pressable
            onPress={handleStartOver}
            disabled={isSaving}
            style={styles.secondaryButton}
            hitSlop={4}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryButtonText}>Discard</Text>
          </Pressable>
        </View>
      ) : (
        <View>
          {showSuggestions && (
            <View style={styles.suggestionsBar}>
              {suggestions.map((suggestion) => (
                <Pressable
                  key={suggestion.text}
                  onPress={() => handleSuggestionSelect(suggestion.text)}
                  style={[styles.suggestionChip, suggestion.detail && styles.suggestionChipTall]}
                  accessibilityRole="button"
                  accessibilityLabel={suggestion.detail ? `${suggestion.text}, ${suggestion.detail}` : suggestion.text}
                >
                  <Text style={styles.suggestionChipText}>{suggestion.text}</Text>
                  {suggestion.detail && (
                    <Text style={styles.suggestionChipDetail} numberOfLines={1}>
                      {suggestion.detail}
                    </Text>
                  )}
                </Pressable>
              ))}
              {isFindingPlaces && (
                <View style={styles.findingPlaces}>
                  <ActivityIndicator size="small" color={colors.textSecondary} />
                  <Text style={styles.findingPlacesText}>Finding places nearby…</Text>
                </View>
              )}
            </View>
          )}
          {/* Always here, so there's a way out of the chat at any point. */}
          <View style={[styles.manualBar, showSuggestions && styles.manualBarUnderSuggestions]}>
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Opens a form for adding a task or event without the chat"
              onPress={openManualFromChat}
              style={({ pressed }) => [styles.manualEntry, pressed && styles.buttonDisabled]}
            >
              <Ionicons name="create-outline" size={16} color={colors.accent} />
              <Text style={styles.manualEntryText}>Create a task manually</Text>
            </Pressable>
          </View>
          <View style={styles.inputBar}>
            <TextInput
              style={styles.replyInput}
              placeholder={suggestions.length > 0 ? "Or type your own..." : current.length === 0 ? "e.g. Dentist Friday at 3" : "Reply..."}
              placeholderTextColor={colors.textMuted}
              value={draft}
              onChangeText={setDraft}
              multiline
            />
            <Pressable
              onPress={handleSend}
              disabled={isSending || !draft.trim()}
              style={[styles.sendButton, (isSending || !draft.trim()) && styles.buttonDisabled]}
              accessibilityRole="button"
              accessibilityLabel="Send"
            >
              <Ionicons name="arrow-up" size={18} color={colors.onSurfaceInverse} />
            </Pressable>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  pinned: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  chatContent: {
    padding: 16,
    paddingBottom: 24,
  },
  earlierButton: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  clearButton: {
    paddingHorizontal: 16,
  },
  clearText: {
    fontSize: type.body,
    color: colors.accent,
  },
  stamp: {
    alignSelf: "center",
    fontSize: type.caption,
    color: colors.textMuted,
    marginTop: 6,
    marginBottom: 10,
  },
  bubble: {
    borderRadius: radius.large,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 10,
    maxWidth: "82%",
  },
  bubbleAssistant: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignSelf: "flex-start",
  },
  bubbleUser: {
    backgroundColor: colors.accentDark,
    alignSelf: "flex-end",
  },
  bubbleTextAssistant: {
    color: colors.textPrimary,
    fontSize: type.large,
    lineHeight: 23,
  },
  bubbleTextUser: {
    color: colors.onSurfaceInverse,
    fontSize: type.large,
    lineHeight: 23,
  },
  resultSection: {
    marginBottom: 10,
  },
  introRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    maxWidth: "86%",
    gap: 8,
  },
  resultBubble: {
    maxWidth: "100%",
    flexShrink: 1,
    marginBottom: 0,
  },
  cardWrap: {
    marginTop: 10,
  },
  cardActionsColumn: {
    gap: 8,
    paddingTop: 2,
  },
  cardActionButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  editorWrap: {
    marginTop: 10,
  },
  error: {
    color: colors.danger,
    marginTop: 8,
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 16,
    // Extra bottom padding - KeyboardAvoidingView
    // otherwise docks this bar flush against the top of the keyboard with
    // no breathing room.
    paddingBottom: 20,
    backgroundColor: colors.surface,
  },
  replyInput: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radius.large,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: type.large,
    maxHeight: 100,
    marginRight: 10,
    color: colors.textPrimary,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  suggestionsBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 2,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  suggestionChip: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  suggestionChipText: {
    color: colors.accent,
    fontSize: type.body,
    fontWeight: "600",
  },
  // A place with its distance and address on a second line.
  suggestionChipTall: {
    borderRadius: radius.medium,
    paddingVertical: 7,
    maxWidth: "100%",
  },
  suggestionChipDetail: {
    color: colors.accent,
    opacity: 0.75,
    fontSize: type.caption,
    marginTop: 1,
  },
  findingPlaces: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 4,
  },
  findingPlacesText: {
    color: colors.textSecondary,
    fontSize: type.caption,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  manualBar: {
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  manualBarUnderSuggestions: {
    borderTopWidth: 0,
  },
  manualEntry: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    minHeight: 44,
  },
  habitHint: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingVertical: 6,
    marginBottom: 10,
  },
  habitHintText: {
    color: colors.textSecondary,
    fontSize: type.body,
  },
  habitHintLink: {
    color: colors.accent,
    fontWeight: "600",
  },
  manualEntryText: {
    color: colors.accent,
    fontSize: type.body,
    fontWeight: "600",
  },
  manualTitleInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: type.title,
    fontWeight: "600",
    color: colors.textPrimary,
    minHeight: 56,
  },
  manualActionsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  manualSaveButton: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: 10,
    paddingHorizontal: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  manualSaveButtonText: {
    color: colors.onSurfaceInverse,
    fontSize: type.large,
    fontWeight: "600",
  },
  saveButton: {
    minHeight: 48,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  actionsBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  secondaryButton: {
    alignSelf: "center",
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  secondaryButtonText: {
    color: colors.textSecondary,
    fontSize: type.body,
  },
});
