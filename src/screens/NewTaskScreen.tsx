import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation, useRoute, type NavigationProp, type ParamListBase } from "@react-navigation/native";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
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
  turnOf,
  type ChatMessage,
} from "../lib/chatHistory";
import { loadChatHistory, saveChatHistory } from "../lib/chatHistoryStore";
import { applyChanges, describeChange, loadChatSnapshot, type ChangeLine, type ChatChange, type ChatSnapshot } from "../lib/chatChanges";
import { batchIntro, draftFor } from "../lib/draftBatch";
import { applyDraftPatch, draftPayload, draftReply, UNCHANGED_NOTE } from "../lib/draftChanges";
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
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import type { ConversationTurn, EditTaskResponse, ParsedTask, ParseTaskResponse, TaskRow } from "../types/task";
import ArrivalReminder from "../components/ArrivalReminder";
import ChangesCard from "../components/ChangesCard";
import ChatSummary from "../components/ChatSummary";
import CheckInPanel from "../components/CheckInPanel";
import TaskCard from "../components/TaskCard";
import PendingTaskFields from "../components/PendingTaskFields";
import PlaceMatchPicker from "../components/PlaceMatchPicker";
import SkyScreen from "../components/SkyScreen";
import { useSky } from "../lib/SkyContext";
import { canPickScreenshot, pickScreenshot, type Screenshot } from "../lib/screenshot";
import { skyChip } from "../lib/sky";

const OPENING_QUESTION = "What's on your mind?";
const CONFIRMATION_MESSAGE = "Got it, here's what I've got:";

// The real places found for something typed, and which one is picked (-1 keeps
// the typed words).
type PlaceChoice = { matches: PlaceMatch[]; selected: number };

function AssistantBubble({ children }: { children: React.ReactNode }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.bubble, styles.bubbleAssistant]}>{children}</View>
  );
}

export default function NewTaskScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { session } = useAuth();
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
  // A screenshot picked but not sent yet.
  const [attached, setAttached] = useState<Screenshot | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  // The one sent with the request in progress, which goes with each of its
  // messages so follow-up questions can still be answered from it.
  const sentShot = useRef<{ at: string; shot: Screenshot } | null>(null);
  // Thumbnails for the chat. Not kept once the app closes.
  const shotUris = useRef(new Map<string, string>());
  const [isSending, setIsSending] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // What's waiting to be saved: usually one, more when a message named several.
  // The one in focus is the one being shown in full and changed.
  const [batch, setBatch] = useState<ParsedTask[]>([]);
  const [focus, setFocus] = useState(0);
  const result: ParsedTask | null = batch[focus] ?? null;
  const setResult = (task: ParsedTask) => setBatch((prev) => prev.map((t, i) => (i === focus ? task : t)));
  // The real places found for the result's location, and which one to use
  // (-1 keeps what the user typed).
  // `query` is what they were found for.
  const [places, setPlaces] = useState<{ query: string | null; matches: PlaceMatch[]; selected: number }>({
    query: null,
    matches: [],
    selected: -1,
  });
  const [error, setError] = useState<string | null>(null);
  const { sky } = useSky();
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
  const { recordCompletion, recordCheckin, recordHabitPiece, refresh: refreshAccomplishments } = useAccomplishments();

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
  // Texting changes to the result: the exchange so far while Aidha needs to know
  // more, and its latest reply (a question, or that it couldn't do it). The reply
  // is shown with the card, and joins the conversation once there's another message.
  const [resultTurns, setResultTurns] = useState<ConversationTurn[]>([]);
  const [resultReply, setResultReply] = useState<string | null>(null);
  const editorJustOpened = useRef(false);
  const titleFocused = useRef(false);
  const groupJustOpened = useRef(false);
  // Where the result starts in the scroll, the focused one within it, and the
  // form within that.
  const resultY = useRef(0);
  const focusedY = useRef(0);
  const formY = useRef(0);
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

  // Locations the user chose on the search screen, which aren't second-guessed.
  const [pickedPlaces, setPickedPlaces] = useState<string[]>([]);
  // The words to look up for a draft's location, or null if they stand as typed.
  function placeQuery(task: ParsedTask): string | null {
    const { location } = task;
    if (!location || pickedPlaces.includes(location.raw_text)) return null;
    if (findSavedPlace(location.raw_text, savedPlaces) || !shouldResolvePlace(location)) return null;
    return location.raw_text;
  }

  // Each place is looked up once and kept, so every draft remembers its own.
  const foundPlaces = useRef(new Map<string, PlaceChoice>());
  const placeLookups = useRef(new Map<string, Promise<PlaceChoice>>());
  const [, setLookupsDone] = useState(0);
  function lookUp(query: string): Promise<PlaceChoice> {
    let lookup = placeLookups.current.get(query);
    if (!lookup) {
      lookup = findPlace(query)
        .catch(() => [])
        .then((matches) => {
          const choice = { matches, selected: matches.length > 0 ? 0 : -1 };
          foundPlaces.current.set(query, choice);
          setLookupsDone((n) => n + 1);
          return choice;
        });
      placeLookups.current.set(query, lookup);
    }
    return lookup;
  }
  function placeFor(task: ParsedTask): PlaceMatch | null {
    const query = placeQuery(task);
    const choice = query ? foundPlaces.current.get(query) : undefined;
    return choice?.matches[choice.selected] ?? null;
  }
  // The ones not in focus need their places too.
  useEffect(() => {
    batch.forEach((task) => {
      const query = placeQuery(task);
      if (query) lookUp(query);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch]);

  // Look up the actual place whenever the focused result's location changes.
  const typedPlace = result ? placeQuery(result) : null;
  useEffect(() => {
    setPlaces({ query: null, matches: [], selected: -1 });
    if (!typedPlace) return;
    let current = true;
    lookUp(typedPlace).then((choice) => {
      if (current) setPlaces({ query: typedPlace, ...choice });
    });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedPlace]);
  const isFindingPlace = typedPlace !== null && places.query !== typedPlace;
  const chosenPlace = (!isFindingPlace && places.matches[places.selected]) || null;
  // What's shown and saved: the result with the found place as its location.
  const shownResult = result ? withPlace(result, chosenPlace) : null;
  // Any of them still waiting on a place.
  const isFindingAny =
    isFindingPlace ||
    batch.some((task) => {
      const query = placeQuery(task);
      return query !== null && !foundPlaces.current.has(query);
    });

  function selectPlace(selected: number) {
    const choice = typedPlace ? foundPlaces.current.get(typedPlace) : undefined;
    if (choice) choice.selected = selected;
    setPlaces((prev) => ({ ...prev, selected }));
  }

  // Changes which draft is shown in full.
  function focusDraft(index: number) {
    setFocus(index);
    setIsEditingResult(false);
    setResultTurns([]);
    setResultReply(null);
  }

  function removeDraft(index: number) {
    setBatch((prev) => prev.filter((_, i) => i !== index));
    focusDraft(Math.min(index < focus ? focus - 1 : focus, batch.length - 2));
  }

  // Edits are made to what's shown; an untouched location keeps the user's
  // words underneath, so it isn't searched for all over again.
  function handleResultEdit(updated: ParsedTask) {
    const untouched = updated.location?.raw_text === shownResult?.location?.raw_text;
    setResult(untouched && result ? { ...updated, location: result.location } : updated);
    setResultTurns([]);
    setResultReply(null);
  }

  // A message sent while there's a result is about that result.
  async function sendResultChange(text: string) {
    if (!result || !shownResult) return;
    // In the middle of a question, the answer is about the same one.
    const target = resultTurns.length > 0 ? focus : draftFor(text, batch, focus);
    if (target !== focus) focusDraft(target);
    const draftTask = batch[target];
    const shownDraft = target === focus ? shownResult : withPlace(draftTask, placeFor(draftTask));
    const asked = resultReply ? addMessage(messages, { role: "assistant", content: resultReply }) : messages;
    setMessages(addMessage(asked, { role: "user", content: text }));
    setDraft("");
    setError(null);
    // "Yes" to a question is an answer; otherwise it settles the draft.
    const settled = resultTurns.length > 0 ? null : draftReply(text);
    setResultReply(null);
    if (settled === "save") return handleSave();
    if (settled === "discard") return handleStartOver();

    const turns: ConversationTurn[] = [...resultTurns, { role: "user", content: text }];
    const thisQuestion = ++questionId.current;
    setIsSending(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("edit-task", {
        body: {
          task: draftPayload(shownDraft),
          messages: turns,
          current_datetime: localIsoNow(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          is_draft: true,
        },
      });
      if (fnError) throw fnError;
      // Discarded or cleared while this was on its way.
      if (thisQuestion !== questionId.current) return;
      const response = data as EditTaskResponse;
      if (response.type === "question") {
        setResultTurns([...turns, { role: "assistant", content: response.question }]);
        setResultReply(response.question);
        return;
      }
      const updated = applyDraftPatch(draftTask, response.data);
      setResultTurns([]);
      if (updated) setBatch((prev) => prev.map((t, i) => (i === target ? updated : t)));
      else setResultReply(UNCHANGED_NOTE);
    } catch {
      if (thisQuestion === questionId.current) setResultReply("I couldn't make that change. Please try again.");
    } finally {
      setIsSending(false);
    }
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
      const sent = sentShot.current;
      const shotTurn = sent ? turnOf(nextMessages, sent.at, turns, openFrom) : null;
      if (shotTurn === null) sentShot.current = null;
      const { data, error: fnError } = await supabase.functions.invoke("parse-task", {
        body: {
          messages: turns,
          open_from: openFrom,
          multi: true,
          current_datetime: localIsoNow(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...(snapshot ? { context: snapshot.context } : {}),
          ...(sent && shotTurn !== null
            ? { image: { data: sent.shot.base64, media_type: "image/jpeg", turn: shotTurn } }
            : {}),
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
        setFocus(0);
        setBatch(response.type === "results" ? response.data : [response.data]);
      }
    } catch (err) {
      if (thisQuestion === questionId.current) setError(err instanceof Error ? err.message : "Failed to parse task.");
    } finally {
      setIsSending(false);
    }
  }

  async function handleAttach() {
    if (isPicking) return;
    if (!canPickScreenshot()) {
      setError("Adding screenshots needs the latest version of the app.");
      return;
    }
    setError(null);
    setIsPicking(true);
    try {
      const shot = await pickScreenshot();
      if (shot) setAttached(shot);
    } catch {
      setError("Couldn't open that picture. Please try another.");
    } finally {
      setIsPicking(false);
    }
  }

  function handleSend() {
    const text = draft.trim();
    if (!text && !attached) return;
    if (result) {
      sendResultChange(text);
      return;
    }
    const content = !attached ? text : text ? `Screenshot: ${text}` : "Screenshot";
    const nextMessages = addMessage(messages, { role: "user", content });
    if (attached) {
      const { at } = nextMessages[nextMessages.length - 1];
      sentShot.current = { at, shot: attached };
      shotUris.current.set(at, attached.uri);
      setAttached(null);
    }
    setMessages(nextMessages);
    setDraft("");
    sendMessages(nextMessages);
  }

  function handleSuggestionSelect(suggestion: string) {
    questionId.current += 1;
    setIsFindingPlaces(false);
    setAttached(null);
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
      else {
        recordHabitPiece(checkin.habit.id, new Date(checkin.at));
        refreshAccomplishments();
      }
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
  // `quietly` leaves the "Saved" alert to the caller, telling it whether the
  // leaving-by reminder had to be skipped.
  async function saveTask(
    task: ParsedTask,
    rawInput: string,
    place: PlaceMatch | null = null,
    quietly?: (departureSkipped: boolean) => void
  ): Promise<TaskRow | null> {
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
    if (quietly) {
      quietly(departureSkipped);
      return saved;
    }
    Alert.alert(
      "Saved",
      departureSkipped
        ? "Task saved. Couldn't access your location, so a \"leaving by\" reminder wasn't set up - enable location access and retry from the task's edit screen."
        : "Task saved successfully."
    );
    return saved;
  }

  // Opens the saved task's detail screen on top of the chat, so Back returns here.
  function openSavedTask(task: TaskRow) {
    navigation.navigate("EditTask", { task });
  }

  // Drops whatever is half done. The conversation itself stays.
  function clearDraft() {
    setPending(null);
    setBatch([]);
    setFocus(0);
    setPickedPlaces([]);
    foundPlaces.current.clear();
    placeLookups.current.clear();
    setDraft("");
    setAttached(null);
    sentShot.current = null;
    setError(null);
    setSuggestions([]);
    setIsFindingPlaces(false);
    questionId.current += 1;
    setIsEditingResult(false);
    setResultTurns([]);
    setResultReply(null);
    setIsManual(false);
    setManualTask(createBlankTask());
  }

  function resetScreen() {
    setShowCheckIn(false);
    clearDraft();
    setMessages((prev) => closeAbandoned(prev));
  }

  // `closes` is false while some of what was asked for is still unsaved.
  function noteSaved(tasks: TaskRow[], closes = true) {
    const content = tasks.map(savedNote).join("\n");
    setMessages((prev) => addMessage(prev, { role: "assistant", content, closes, taskIds: tasks.map((t) => t.id) }));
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
              <Text style={[styles.clearText, { color: sky.ink }]}>Clear chat</Text>
            </Pressable>
          )
        : undefined,
    });
    // confirmClearChat only uses setters and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, canClear, isManual, sky]);

  // What the request in progress began with, or null if there's none.
  function openRequest(now: Date): string | null {
    return messages.slice(requestStart(messages, now)).find((m) => m.role === "user")?.content ?? null;
  }

  async function handleSave() {
    if (!shownResult || isFindingAny || isSaving) return;
    const last = messages[messages.length - 1];
    const firstMessage = (last && openRequest(new Date(last.at))) ?? shownResult.title;
    if (batch.length > 1) return saveAll(firstMessage);
    const saved = await saveTask(shownResult, firstMessage, chosenPlace);
    if (saved) {
      clearDraft();
      noteSaved([saved]);
      openSavedTask(saved);
    }
  }

  // Saves every draft and stays in the chat. If one fails, it and the rest wait.
  async function saveAll(rawInput: string) {
    const saved: TaskRow[] = [];
    let skipped = false;
    for (const [i, task] of batch.entries()) {
      const place = i === focus ? chosenPlace : placeFor(task);
      const row = await saveTask(withPlace(task, place), rawInput, place, (missed) => {
        skipped = skipped || missed;
      });
      if (!row) break;
      saved.push(row);
    }
    if (saved.length === 0) return;
    setSummaryToken((n) => n + 1);
    const all = saved.length === batch.length;
    if (all) clearDraft();
    else {
      setBatch(batch.slice(saved.length));
      focusDraft(0);
    }
    noteSaved(saved, all);
    if (all) {
      Alert.alert(
        "Saved",
        skipped
          ? `${saved.length} saved. Couldn't access your location, so "leaving by" reminders weren't all set up - enable location access and retry from each one's edit screen.`
          : `${saved.length} saved.`
      );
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
      noteSaved([saved]);
    } else {
      // Anything unfinished in the chat is about something else, so it stays,
      // and a note about this one would only interrupt it.
      if (!pending && !result && openRequest(new Date()) === null) noteSaved([saved]);
    }
    closeManual();
    if (!manualFrom) openSavedTask(saved);
  }

  function handleStartOver() {
    const content = batch.length > 1 ? "Okay, I dropped those." : "Okay, I dropped that one.";
    clearDraft();
    setMessages((prev) => addMessage(prev, { role: "assistant", content, closes: true }));
  }

  // A place still being looked up would be saved, or changed, half known.
  const canSend = (Boolean(draft.trim()) || Boolean(attached)) && !isSending && !isSaving && !isFindingPlace;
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
    // While editing, only a group opening moves the form, to its top so the
    // group fits. A choice inside one shouldn't move what was just tapped.
    if (!isEditingResult || editorJustOpened.current) settleScroll();
    else if (groupJustOpened.current) scrollToForm();
    editorJustOpened.current = false;
    groupJustOpened.current = false;
  }

  function scrollToForm() {
    chatScroll.current?.scrollTo({ y: Math.max(0, resultY.current + focusedY.current + formY.current - 8), animated: true });
  }

  // The keyboard coming or going. The title is at the top of the form, and
  // what else can be typed is at its end.
  function handleViewportChange() {
    setIsScrollable(contentHeight.current > viewportHeight.current + 1);
    if (isEditingResult && titleFocused.current) scrollToForm();
    else settleScroll();
  }

  function toggleEditor() {
    editorJustOpened.current = !isEditingResult;
    titleFocused.current = false;
    setIsEditingResult(!isEditingResult);
  }

  // Goes to the top of the last chat, or most of a screen up when that chat is
  // short enough to be in view already.
  function showEarlier() {
    const pageUp = scrollY.current - viewportHeight.current * 0.8;
    chatScroll.current?.scrollTo({ y: Math.max(0, Math.min(lastChatY.current - 8, pageUp)), animated: true });
  }

  function bubble(message: ChatMessage) {
    const picture = message.role === "user" ? shotUris.current.get(message.at) : undefined;
    return message.role === "user" ? (
      <View style={[styles.bubble, styles.bubbleUser]}>
        {picture && <Image source={{ uri: picture }} style={styles.bubbleShot} accessibilityLabel="Your screenshot" />}
        <Text style={styles.bubbleTextUser} selectable>{message.content}</Text>
      </View>
    ) : (
      <AssistantBubble>
        <Text style={styles.bubbleTextAssistant} selectable>{message.content}</Text>
      </AssistantBubble>
    );
  }

  function pageArrow(icon: "chevron-back" | "chevron-forward", index: number, label: string) {
    const isEnd = index < 0 || index >= batch.length;
    return (
      <Pressable
        onPress={() => focusDraft(index)}
        disabled={isEnd}
        style={[styles.cardActionButton, isEnd && styles.pagerArrowOff]}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: isEnd }}
      >
        <Ionicons name={icon} size={18} color={colors.accent} />
      </Pressable>
    );
  }

  function removeButton(index: number) {
    return (
      <Pressable
        onPress={() => removeDraft(index)}
        style={styles.cardActionButton}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${batch[index].title}`}
      >
        <Ionicons name="trash-outline" size={16} color={colors.textSecondary} />
      </Pressable>
    );
  }

  if (isManual) {
    return (
      <SkyScreen>
    <KeyboardAvoidingView
        style={styles.flex}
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
    </SkyScreen>
    );
  }

  return (
    <SkyScreen>
    <KeyboardAvoidingView
      style={styles.flex}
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
          handleViewportChange();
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
              <Text style={[styles.stamp, { color: sky.muted }]}>{stampLabel(message.at, now)}</Text>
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

        {/* Away while it's being changed, so the old version isn't taken for the new one. */}
        {result && !isSending && (
          <View
            style={styles.resultSection}
            onLayout={(event) => {
              resultY.current = event.nativeEvent.layout.y;
            }}
          >
            {batch.length > 1 && (
              <AssistantBubble>
                <Text style={styles.bubbleTextAssistant}>{batchIntro(batch.length)}</Text>
              </AssistantBubble>
            )}

            {batch.length > 1 && (
              <View style={styles.pager}>
                {pageArrow("chevron-back", focus - 1, "Previous")}
                <Text style={[styles.pagerText, { color: sky.ink }]} accessibilityLiveRegion="polite">
                  {focus + 1} of {batch.length}
                </Text>
                {pageArrow("chevron-forward", focus + 1, "Next")}
              </View>
            )}

            {/* Keyed by position, so each card starts fresh. */}
            <View
              key={focus}
              onLayout={(event) => {
                focusedY.current = event.nativeEvent.layout.y;
              }}
            >
              <View style={styles.introRow}>
                <View style={[styles.bubble, styles.bubbleAssistant, styles.resultBubble]}>
                  {/* With several, the line above introduces them. */}
                  {(batch.length === 1 || resultReply || result.confirmation_note) && (
                    <Text style={styles.bubbleTextAssistant}>
                      {resultReply ?? result.confirmation_note ?? CONFIRMATION_MESSAGE}
                    </Text>
                  )}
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
                      onChoosePlace={toggleEditor}
                    />
                  )}
                  {!isEditingResult && typedPlace && (
                    <PlaceMatchPicker
                      typed={typedPlace}
                      finding={isFindingPlace}
                      matches={places.matches}
                      selected={places.selected}
                      onSelect={selectPlace}
                    />
                  )}
                </View>
                <View style={styles.cardActionsColumn}>
                  <Pressable
                    onPress={toggleEditor}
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
                  {batch.length > 1 && removeButton(focus)}
                </View>
              </View>

              {isEditingResult && (
                <View
                  style={styles.editorWrap}
                  onLayout={(event) => {
                    formY.current = event.nativeEvent.layout.y;
                  }}
                >
                  <PendingTaskFields
                    task={shownResult!}
                    onChange={handleResultEdit}
                    key={focus}
                    onPlacePicked={(text) => setPickedPlaces((prev) => [...prev, text])}
                    onOpenGroup={() => {
                      groupJustOpened.current = true;
                    }}
                    onTitleFocusChange={(isFocused) => {
                      titleFocused.current = isFocused;
                    }}
                  />
                </View>
              )}
            </View>
          </View>
        )}

        {error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>

      {result && (
        <View style={styles.actionsBar}>
          <Pressable
            onPress={handleStartOver}
            disabled={isSaving}
            style={styles.secondaryButton}
            hitSlop={4}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryButtonText}>{batch.length > 1 ? "Discard all" : "Discard"}</Text>
          </Pressable>
          <Pressable
            onPress={handleSave}
            disabled={isSaving || isFindingAny || isSending}
            style={[styles.saveButton, (isSaving || isFindingAny || isSending) && styles.buttonDisabled]}
            accessibilityRole="button"
          >
            {isSaving ? (
              <ActivityIndicator color={colors.onSurfaceInverse} size="small" />
            ) : (
              <Text style={styles.manualSaveButtonText}>
                {isFindingAny ? "Finding the place…" : batch.length > 1 ? `Save all ${batch.length}` : `Save ${result.type}`}
              </Text>
            )}
          </Pressable>
        </View>
      )}
      {/* The form has its own fields to type in. */}
      {!(result && isEditingResult) && (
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
          {/* Always here, so there's a way out of the chat at any point. A result has its pencil instead. */}
          {!result && (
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
          )}
          {attached && !result && (
            <View style={styles.attachment}>
              <Image source={{ uri: attached.uri }} style={styles.attachmentShot} accessibilityLabel="Screenshot to send" />
              <Text style={styles.attachmentText}>Ready to read. Add a note, or just send.</Text>
              <Pressable
                onPress={() => setAttached(null)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Remove screenshot"
              >
                <Ionicons name="close-circle" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
          )}
          <View style={styles.inputBar}>
            {/* Away while there's a draft, when messages are changes to it. */}
            {!result && (
              <Pressable
                onPress={handleAttach}
                disabled={isPicking || isSending}
                style={[styles.attachButton, isSending && styles.buttonDisabled]}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Add a screenshot"
              >
                {isPicking ? (
                  <ActivityIndicator size="small" color={colors.textSecondary} />
                ) : (
                  <Ionicons name="image-outline" size={24} color={colors.textSecondary} />
                )}
              </Pressable>
            )}
            <TextInput
              style={styles.replyInput}
              placeholder={attached ? "Add a note (optional)" : result ? (resultTurns.length > 0 ? "Reply..." : batch.length > 1 ? `Change ${result.title}…` : "e.g. Make it 6pm") : suggestions.length > 0 ? "Or type your own..." : current.length === 0 ? "e.g. Dentist Friday at 3" : "Reply..."}
              placeholderTextColor={colors.textMuted}
              value={draft}
              onChangeText={setDraft}
              multiline
            />
            <Pressable
              onPress={handleSend}
              disabled={!canSend}
              style={[styles.sendButton, !canSend && styles.buttonDisabled]}
              accessibilityRole="button"
              accessibilityLabel="Send"
            >
              <Ionicons name="arrow-up" size={18} color={colors.onSurfaceInverse} />
            </Pressable>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
    </SkyScreen>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: {
    flex: 1,
  },
  pinned: {
    paddingHorizontal: 16,
    paddingVertical: 10,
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
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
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
  pager: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 10,
  },
  pagerText: {
    fontSize: type.body,
    color: colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  pagerArrowOff: {
    opacity: 0.35,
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
    ...skyChip(colors),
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
  attachButton: {
    width: 32,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },
  attachment: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  attachmentShot: {
    width: 44,
    height: 60,
    borderRadius: radius.small,
    backgroundColor: colors.background,
  },
  attachmentText: {
    flex: 1,
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  bubbleShot: {
    width: 120,
    height: 180,
    borderRadius: radius.small,
    marginBottom: 6,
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
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginBottom: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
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
    flex: 1,
    minHeight: 48,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  actionsBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  secondaryButton: {
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  secondaryButtonText: {
    color: colors.textSecondary,
    fontSize: type.body,
  },
});
