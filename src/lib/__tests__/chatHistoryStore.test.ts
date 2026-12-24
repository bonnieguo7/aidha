import type { ChatMessage } from "../chatHistory";
import { loadChatHistory, saveChatHistory } from "../chatHistoryStore";

jest.mock("@react-native-async-storage/async-storage", () => {
  const stored = new Map<string, string>();
  return {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => void stored.set(key, value),
  };
});

const message = (content: string): ChatMessage => ({ role: "user", content, at: "2026-12-24T15:00:00.000Z" });

describe("chat history store", () => {
  it("keeps each account's chat to itself", async () => {
    await saveChatHistory("a", [message("from a")]);
    expect(await loadChatHistory("b")).toEqual([]);
    await saveChatHistory("b", [message("from b")]);
    expect(await loadChatHistory("a")).toEqual([message("from a")]);
  });

  it("forgets a cleared chat", async () => {
    await saveChatHistory("c", [message("hello")]);
    await saveChatHistory("c", []);
    expect(await loadChatHistory("c")).toEqual([]);
  });
});
