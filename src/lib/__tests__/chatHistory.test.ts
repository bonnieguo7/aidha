import {
  addMessage,
  closeAbandoned,
  MAX_MESSAGES,
  mergeHistory,
  requestStart,
  savedNote,
  sittingStart,
  toTurns,
  type ChatMessage,
} from "../chatHistory";

const now = new Date("2026-12-24T12:00:00Z");
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
const user = (content: string, minutes: number): ChatMessage => ({ role: "user", content, at: ago(minutes) });
const reply = (content: string, minutes: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  role: "assistant",
  content,
  at: ago(minutes),
  ...extra,
});

describe("chat history", () => {
  const talk = [
    user("dentist friday", 200),
    reply("What time?", 199),
    user("dinner at 7", 10),
    reply("Saved event: Dinner", 9, { closes: true, taskIds: ["a"] }),
    user("make it 8", 1),
  ];

  it("keeps only the latest messages", () => {
    let messages: ChatMessage[] = [];
    for (let i = 0; i < MAX_MESSAGES + 5; i++) messages = addMessage(messages, { role: "user", content: `${i}` }, now);
    expect(messages).toHaveLength(MAX_MESSAGES);
    expect(messages[0].content).toBe("5");
  });

  it("starts a new sitting after a pause, and a new request after a finished one", () => {
    expect(sittingStart(talk, now)).toBe(2);
    expect(requestStart(talk, now)).toBe(4);
    expect(requestStart(talk.slice(0, 2), now)).toBe(2);
  });

  it("marks saved items with their ref, and starts with the user", () => {
    const sent = toTurns(talk.slice(3), (id) => (id === "a" ? "t3" : undefined), now);
    expect(sent.turns.map((t) => t.content)).toEqual(["(earlier conversation)", "Saved event: Dinner [t3]", "make it 8"]);
    expect(sent.openFrom).toBe(2);
  });

  it("never holds a message twice", () => {
    expect(mergeHistory(talk, talk)).toEqual(talk);
    expect(mergeHistory([...talk.slice(0, 2), ...talk.slice(0, 2)], [])).toEqual(talk.slice(0, 2));
    expect(mergeHistory(talk.slice(0, 3), talk.slice(2))).toEqual(talk);
  });

  it("closes a request that was left unanswered", () => {
    expect(closeAbandoned(talk, now)).toHaveLength(talk.length + 1);
    expect(closeAbandoned(talk.slice(0, 4), now)).toHaveLength(4);
    expect(closeAbandoned(talk.slice(0, 2), now)).toHaveLength(2);
    expect(closeAbandoned([reply("Here's what I'll change:", 1, { proposal: true })], now)).toHaveLength(2);
  });

  it("describes what was saved", () => {
    expect(savedNote({ type: "task", title: "Pay rent", datetime: null })).toBe("Saved task: Pay rent");
  });
});
