// The chat kept between visits: what was said, which requests are finished, and
// what the AI is sent of it.
import type { ConversationTurn, TaskRow } from "../types/task";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  at: string;
  // A reply that finishes a request: saved, changed or dropped.
  closes?: boolean;
  // Changes waiting for Confirm, which don't survive the app closing.
  proposal?: boolean;
  // Tasks or events this reply is about, so a follow-up can point at them.
  taskIds?: string[];
}

export const MAX_MESSAGES = 50;
// A pause this long ends a sitting, and any request left unfinished.
const PAUSE_MS = 30 * 60_000;

export function addMessage(
  messages: ChatMessage[],
  message: Omit<ChatMessage, "at">,
  now: Date = new Date()
): ChatMessage[] {
  return [...messages, { ...message, at: now.toISOString() }].slice(-MAX_MESSAGES);
}

// Puts the saved history together with what's already on screen, which can
// overlap it: a reload while developing loads it a second time.
export function mergeHistory(stored: ChatMessage[], onScreen: ChatMessage[]): ChatMessage[] {
  const unique = new Map<string, ChatMessage>();
  for (const message of [...stored, ...onScreen]) unique.set(`${message.at}${message.role}`, message);
  return [...unique.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-MAX_MESSAGES);
}

export function pausedBetween(earlier: ChatMessage, later: ChatMessage): boolean {
  return Date.parse(later.at) - Date.parse(earlier.at) > PAUSE_MS;
}

// Where the current sitting starts: after the last long pause.
export function sittingStart(messages: ChatMessage[], now: Date): number {
  let next = now.getTime();
  for (let i = messages.length - 1; i >= 0; i--) {
    const at = Date.parse(messages[i].at);
    if (next - at > PAUSE_MS) return i + 1;
    next = at;
  }
  return 0;
}

// Where the current request starts: after the last finished one, or a pause.
export function requestStart(messages: ChatMessage[], now: Date): number {
  let finished = 0;
  messages.forEach((m, i) => {
    if (m.closes) finished = i + 1;
  });
  return Math.max(finished, sittingStart(messages, now));
}

// Closes off a request that was left with nothing to answer it, such as an
// unsaved draft when the app was closed.
export function closeAbandoned(messages: ChatMessage[], now: Date = new Date()): ChatMessage[] {
  const last = messages[messages.length - 1];
  if (!last || last.closes || !(last.role === "user" || last.proposal)) return messages;
  return addMessage(messages, { role: "assistant", content: "That one wasn't saved.", closes: true }, now);
}

export function referencedTaskIds(messages: ChatMessage[]): string[] {
  return [...new Set(messages.flatMap((m) => m.taskIds ?? []))];
}

// Where the message sent at `at` falls in what the AI is sent, or null once its
// request is finished. `turns` and `openFrom` are what toTurns returned.
export function turnOf(
  messages: ChatMessage[],
  at: string,
  turns: ConversationTurn[],
  openFrom: number
): number | null {
  const index = messages.findIndex((m) => m.role === "user" && m.at === at);
  if (index < 0) return null;
  // toTurns may have put a line in front.
  const turn = index + turns.length - messages.length;
  return turn >= openFrom ? turn : null;
}

// What the AI is sent. `refOf` gives a task's ref in the list sent alongside;
// `openFrom` is where the current request starts.
export function toTurns(
  messages: ChatMessage[],
  refOf: (taskId: string) => string | undefined,
  now: Date
): { turns: ConversationTurn[]; openFrom: number } {
  const turns: ConversationTurn[] = messages.map((m) => {
    const refs = (m.taskIds ?? []).map(refOf).filter(Boolean);
    return { role: m.role, content: refs.length > 0 ? `${m.content} [${refs.join(", ")}]` : m.content };
  });
  let openFrom = requestStart(messages, now);
  // The API wants the user to speak first.
  if (turns[0]?.role === "assistant") {
    turns.unshift({ role: "user", content: "(earlier conversation)" });
    openFrom += 1;
  }
  return { turns, openFrom };
}

function dayAndTime(date: Date): string {
  const day = date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return `${day} at ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

export function savedNote(task: Pick<TaskRow, "type" | "title" | "datetime">): string {
  const when = task.datetime ? `, ${dayAndTime(new Date(task.datetime))}` : "";
  return `Saved ${task.type}: ${task.title}${when}`;
}

// The time shown above the first message of a sitting.
export function stampLabel(at: string, now: Date): string {
  const date = new Date(at);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const daysAgo = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (daysAgo === 0) return `Today at ${time}`;
  if (daysAgo === 1) return `Yesterday at ${time}`;
  return dayAndTime(date);
}
