import {
  composeMorningMessage,
  formatClock,
  habitState,
  isDigestDue,
  toLocalWallClock,
  type DigestHabit,
  type DigestItem,
} from "../../../supabase/functions/_shared/morningDigest";
import { habitProgress } from "../habits";

// Dec 3 2026 is a Thursday.
const TODAY = "2026-12-03";

const item = (over: Partial<DigestItem>): DigestItem => ({
  type: "task",
  title: "Thing",
  when: null,
  leaveBy: null,
  location: null,
  priority: "normal",
  flexible: false,
  ...over,
});

const habit = (over: Partial<DigestHabit>): DigestHabit => ({
  title: "Habit",
  cadence: "daily",
  target: 1,
  checkins: [],
  ...over,
});

describe("composeMorningMessage", () => {
  it("summarizes events, tasks and habits for the day", () => {
    const message = composeMorningMessage({
      today: TODAY,
      items: [
        item({ type: "event", title: "Dinner at Crown Shy", when: `${TODAY}T19:00`, location: "Crown Shy" }),
        item({ type: "event", title: "Lunch with Sam", when: `${TODAY}T12:30`, location: "Umeko", leaveBy: `${TODAY}T12:05` }),
        item({ type: "event", title: "Tomorrow's thing", when: "2026-12-04T09:00" }),
        item({ title: "Pay rent", when: `${TODAY}T17:00` }),
        item({ title: "Book bus", when: "2026-12-01T09:00", flexible: true }),
        item({ title: "Call the bank", priority: "high", flexible: true }),
        item({ title: "Return library book", when: "2026-12-01T10:00" }),
        item({ title: "Clean the garage", priority: "low", flexible: true }),
      ],
      includeHabits: true,
      habits: [
        habit({ title: "Clean my room", checkins: ["2026-12-02T21:00", "2026-12-01T21:00"] }),
        habit({ title: "Gym", cadence: "weekly", target: 3, checkins: ["2026-12-01T07:00"] }),
        habit({ title: "Water plants", checkins: [`${TODAY}T07:00`] }),
      ],
    });

    expect(message).toBe(
      [
        "Good morning! ☀️ Here's Thursday, December 3.",
        "Packed schedule! Future you says thanks in advance.",
        "📅 Coming up\n• 12:30 PM Lunch with Sam @ Umeko (leave by 12:05 PM)\n• 7:00 PM Dinner at Crown Shy",
        "✅ On your plate\n• Book bus\n• 5:00 PM Pay rent\n• Call the bank (high priority)",
        "⏰ Carried over\n• Return library book (from Dec 1)",
        "Plus 1 task for whenever you have time.",
        "🎯 If you only do one thing: Call the bank.",
        "🔁 Habits\n• Clean my room 🔥 2\n• Gym (1 of 3 this week)",
        "Go get 'em 💪",
      ].join("\n\n")
    );
  });

  it("leaves off the remarks about the day ahead when asked for later on", () => {
    expect(composeMorningMessage({ today: TODAY, items: [], habits: [], greeting: "Good evening!" })).toBe(
      "Good evening! Here's Thursday, December 3.\n\n📅 Nothing on your calendar today.\n\n✅ Nothing due today. Gold star for past you."
    );
  });

  it("reads differently from one day to the next, but the same all day", () => {
    const on = (today: string) => composeMorningMessage({ today, items: [], habits: [] });
    const week = ["07", "08", "09", "10", "11", "12", "13"].map((d) => on(`2026-12-${d}`));
    expect(on("2026-12-07")).toBe(week[0]);
    const openers = week.map((m) => m.split(" Here's")[0]);
    expect(new Set(openers).size).toBeGreaterThanOrEqual(5);
    week.slice(1).forEach((m, i) => expect(m.split("\n\n")[1]).not.toBe(week[i].split("\n\n")[1]));
  });

  it("trims a long list", () => {
    const items = Array.from({ length: 9 }, (_, i) => item({ title: `T${i}`, when: `${TODAY}T1${i}:00` }));
    const message = composeMorningMessage({ today: TODAY, items, habits: [] });
    expect(message).toContain("…and 3 more");
    expect(message).not.toContain("T7");
  });

  it("flags a weekly habit with no spare days left", () => {
    // Sunday: one day left, one still needed.
    const message = composeMorningMessage({
      today: "2026-12-06",
      items: [],
      includeHabits: true,
      habits: [habit({ title: "Clean the bathroom", cadence: "weekly" })],
    });
    expect(message).toContain("Clean the bathroom (0 of 1 this week, needed today to stay on track)");
  });
});

describe("found places in the summary", () => {
  it("shows the name without the address, and not at all when the title has it", () => {
    const message = composeMorningMessage({
      today: TODAY,
      items: [
        item({ type: "event", title: "Manicure at Mellow Nails", when: `${TODAY}T17:00`, location: "Mellow Nails, 242-02 61st Ave, Douglaston" }),
        item({ type: "event", title: "Coffee", when: `${TODAY}T09:00`, location: "Birch Coffee, 8 Spruce St" }),
      ],
      habits: [],
    });
    expect(message).toContain("• 5:00 PM Manicure at Mellow Nails\n".trim());
    expect(message).not.toContain("242-02");
    expect(message).toContain("Coffee @ Birch Coffee");
  });
});

describe("habitState", () => {
  it("agrees with the app's own habit progress", () => {
    const checkins = ["2026-12-02T21:00", "2026-12-01T08:00", "2026-11-25T08:00", "2026-11-24T08:00", "2026-11-17T08:00"];
    for (const [cadence, target] of [["daily", 1], ["weekly", 2], ["monthly", 2]] as const) {
      const app = habitProgress(
        { cadence, target_count: target },
        checkins.map((c) => new Date(c).toISOString()),
        new Date(`${TODAY}T08:00:00`)
      );
      const shared = habitState(habit({ cadence, target, checkins }), TODAY);
      expect([shared.done, shared.streak]).toEqual([app.done, app.streak]);
    }
  });
});

describe("toLocalWallClock", () => {
  it("converts to the wall clock in a time zone", () => {
    expect(toLocalWallClock("2026-12-03T13:00:00Z", "America/New_York")).toBe("2026-12-03T08:00");
    expect(toLocalWallClock("2026-12-03T05:00:00Z", "America/New_York")).toBe("2026-12-03T00:00");
    expect(toLocalWallClock("2026-07-01T23:30:00Z", "Asia/Tokyo")).toBe("2026-07-02T08:30");
    expect(() => toLocalWallClock("2026-12-03T13:00:00Z", "Nowhere/City")).toThrow();
  });
});

describe("isDigestDue", () => {
  it("is due from the chosen time for a few hours, once a day", () => {
    expect(isDigestDue("08:00", `${TODAY}T07:59`, false)).toBe(false);
    expect(isDigestDue("08:00", `${TODAY}T08:00`, false)).toBe(true);
    expect(isDigestDue("08:00", `${TODAY}T10:59`, false)).toBe(true);
    expect(isDigestDue("08:00", `${TODAY}T11:00`, false)).toBe(false);
    expect(isDigestDue("08:00", `${TODAY}T08:05`, true)).toBe(false);
  });
});

describe("formatClock", () => {
  it("writes 12-hour times", () => {
    expect([formatClock(`${TODAY}T00:05`), formatClock(`${TODAY}T12:00`), formatClock(`${TODAY}T13:45`)]).toEqual([
      "12:05 AM",
      "12:00 PM",
      "1:45 PM",
    ]);
  });
});

describe("the morning message", () => {
  it("leaves habits out unless asked for them", () => {
    const habits = [habit({ title: "Read" })];
    expect(composeMorningMessage({ today: TODAY, items: [], habits })).not.toContain("Habits");
    expect(composeMorningMessage({ today: TODAY, items: [], habits, includeHabits: true })).toContain("• Read");
  });
});
