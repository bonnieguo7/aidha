import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { AppState } from "react-native";
import { recordDeparture } from "./departures";
import { dismissDepartureCard } from "./liveActivity";
import { LEAVING_CATEGORY } from "./notifications";
import { supabase } from "./supabase";
import type { TaskRow } from "../types/task";

// The "I left!" button on the "time to leave" notification (long-press it). The
// tap doesn't open the app: iOS runs it in the background for a moment, which
// may not be long enough to reach the server. So the time is written down on the
// phone first and sent from there, again later if need be.

const LEFT_ACTION = "left";
const PENDING_KEY = "leave-action:pending";

interface Pending {
  taskId: string;
  leftAt: string;
}

// One at a time, so two can't overwrite each other's list.
let queue: Promise<unknown> = Promise.resolve();
function inTurn(work: () => Promise<void>): Promise<void> {
  const next = queue.then(work).catch((err) => console.error("leaveAction", err));
  queue = next;
  return next;
}

async function readPending(): Promise<Pending[]> {
  return JSON.parse((await AsyncStorage.getItem(PENDING_KEY)) ?? "[]") as Pending[];
}

async function send({ taskId, leftAt }: Pending): Promise<boolean> {
  const { data, error } = await supabase.from("tasks").select("*").eq("id", taskId).maybeSingle();
  if (error) return false;
  if (!data) return true; // Deleted since.
  const task = data as TaskRow;
  const result = await recordDeparture(task, new Date(leftAt));
  if (result.error) return false;
  await dismissDepartureCard(task.leaving_by);
  return true;
}

export function sendPendingDepartures(): Promise<void> {
  return inTurn(async () => {
    for (const item of await readPending()) {
      if (!(await send(item))) continue;
      const rest = (await readPending()).filter((p) => p.taskId !== item.taskId);
      await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(rest));
    }
  });
}

export async function handleLeaveAction(response: Notifications.NotificationResponse | null | undefined): Promise<void> {
  if (response?.actionIdentifier !== LEFT_ACTION) return;
  const taskId = response.notification.request.content.data?.leaveTaskId;
  if (typeof taskId !== "string") return;
  const leftAt = new Date().toISOString();
  Notifications.clearLastNotificationResponse();
  await inTurn(async () => {
    const pending = await readPending();
    // The same tap can arrive twice; the first time is the one that counts.
    if (pending.some((p) => p.taskId === taskId)) return;
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify([...pending, { taskId, leftAt }]));
  });
  await sendPendingDepartures();
}

// Called once from index.ts, so it's in place when iOS starts the app just to
// deliver the tap.
export function listenForLeaveAction(): void {
  try {
    Notifications.setNotificationCategoryAsync(LEAVING_CATEGORY, [
      {
        identifier: LEFT_ACTION,
        buttonTitle: "I left!",
        options: { opensAppToForeground: false, isAuthenticationRequired: false },
      },
    ]).catch((err) => console.error("leaveAction: button not set up", err));
    Notifications.addNotificationResponseReceivedListener((response) => void handleLeaveAction(response));
    // A tap that got here before the listener did.
    void handleLeaveAction(Notifications.getLastNotificationResponse());
    AppState.addEventListener("change", (state) => {
      if (state === "active") void sendPendingDepartures();
    });
    void sendPendingDepartures();
  } catch {
    // Notifications aren't available (web, or an older build).
  }
}
