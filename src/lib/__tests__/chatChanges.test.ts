import { describeContext, validateChanges, type ChatContext } from "../../../supabase/functions/_shared/chatChanges";

const context: ChatContext = {
  items: [
    { ref: "t1", type: "task", title: "Pay rent", when: "2026-12-03T17:00", repeats: true },
    { ref: "t2", type: "event", title: "Dinner at Crown Shy", when: "2026-12-03T19:00", repeats: false },
  ],
  habits: [{ ref: "h1", title: "Clean my room", cadence: "daily", done: 0, target: 1 }],
};
const TODAY = "2026-12-03";

describe("describeContext", () => {
  it("lists items and habits under their refs", () => {
    const text = describeContext(context);
    expect(text).toContain("t1 | task | Pay rent | 2026-12-03 17:00 | repeats");
    expect(text).toContain("h1 | Clean my room | 0 of 1 today");
    expect(describeContext({ items: [], habits: [] })).toContain("(none)");
  });
});

describe("validateChanges", () => {
  it("renames a task or event, but not to nothing or the same name", () => {
    const rename = (title: unknown, ref = "t2") => validateChanges([{ action: "rename", ref, title }], context, TODAY);
    expect(rename("  Dinner with Sam ")).toEqual([{ action: "rename", ref: "t2", title: "Dinner with Sam" }]);
    expect(rename("Dinner at Crown Shy")).toEqual([]);
    expect(rename("   ")).toEqual([]);
    expect(rename("Tidy", "h1")).toEqual([]);
  });

  it("keeps sensible changes, defaulting a check-in to today", () => {
    expect(
      validateChanges(
        [
          { action: "complete", ref: "t1" },
          { action: "check_in", ref: "h1" },
          { action: "check_in", ref: "h1", date: "2026-12-02" },
          { action: "reschedule", ref: "t2", datetime: "2026-12-03T20:00:00Z" },
        ],
        context,
        TODAY
      )
    ).toEqual([
      { action: "complete", ref: "t1" },
      { action: "check_in", ref: "h1", date: TODAY },
      { action: "check_in", ref: "h1", date: "2026-12-02" },
      { action: "reschedule", ref: "t2", datetime: "2026-12-03T20:00:00" },
    ]);
  });

  it("drops unknown refs, mismatched actions, bad dates and repeats", () => {
    expect(
      validateChanges(
        [
          { action: "complete", ref: "t9" },
          { action: "complete", ref: "h1" },
          { action: "check_in", ref: "t1" },
          { action: "check_in", ref: "h1", date: "2026-12-04" },
          { action: "check_in", ref: "h1", date: "2026-02-30" },
          { action: "reschedule", ref: "t2", datetime: "tonight" },
          { action: "delete", ref: "t1" },
          null,
          { action: "complete", ref: "t1" },
          { action: "complete", ref: "t1" },
        ],
        context,
        TODAY
      )
    ).toEqual([{ action: "complete", ref: "t1" }]);
    expect(validateChanges("nope", context, TODAY)).toEqual([]);
  });
});
