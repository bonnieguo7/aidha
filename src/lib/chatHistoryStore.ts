// The chat is kept on the phone only, separately for each account. It outlasts
// signing out, so it's there on signing back in; Clear chat removes it.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { MAX_MESSAGES, type ChatMessage } from "./chatHistory";

const PREFIX = "chat_history:";

export async function loadChatHistory(userId: string): Promise<ChatMessage[]> {
  try {
    const stored = JSON.parse((await AsyncStorage.getItem(PREFIX + userId)) ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((m) => m && typeof m.content === "string" && m.content && typeof m.at === "string");
  } catch {
    return [];
  }
}

export async function saveChatHistory(userId: string, messages: ChatMessage[]): Promise<void> {
  await AsyncStorage.setItem(PREFIX + userId, JSON.stringify(messages.slice(-MAX_MESSAGES))).catch(() => {});
}
