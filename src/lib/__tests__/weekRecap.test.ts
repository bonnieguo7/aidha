import type { CompletedItem } from "../fetchAccomplishments";
import { weekRecap } from "../weekRecap";

// Thursday; its week started Monday the 21st.
const now = new Date(2026, 11, 24, 12);
const at = (day: number, hour = 9) => new Date(2026, 11, day, hour).toISOString();

const habit = (id: string, title: string, day: number) =>
  ({ kind: "habit", id: `${id}-${day}`, title, completed_at: at(day), habit: { id } }) as unknown as CompletedItem;
const task = (id: string, title: string, day: number) =>
  ({ kind: "task", id, title, completed_at: at(day) }) as unknown as CompletedItem;

const items = [task("t", "Pay rent", 23), habit("a", "Read", 22), habit("b", "Walk", 21), habit("b", "Walk", 22)];
const times = items.map((i) => i.completed_at);

describe("weekRecap", () => {
  it("counts the week, marks its days and lists habits before tasks", () => {
    const recap = weekRecap(items, times, now);
    expect(recap.count).toBe(4);
    expect(recap.days).toEqual(["done", "done", "done", "open", "ahead", "ahead", "ahead"]);
    expect(recap.wins.map((w) => [w.title, w.days])).toEqual([["Walk", 2], ["Read", 1], ["Pay rent", null]]);
    expect(recap.comparison).toBeNull();
  });

  it("compares with last week only when this one is ahead", () => {
    const last = (days: number[]) => weekRecap(items, [...times, ...days.map((d) => at(d))], now).comparison;
    expect(last([14, 15])).toBe("2 more than all of last week");
    expect(last([14, 15, 19, 19, 19])).toBe("2 ahead of this time last week");
    expect(last([14, 14, 15, 15, 16])).toBeNull();
  });
});
