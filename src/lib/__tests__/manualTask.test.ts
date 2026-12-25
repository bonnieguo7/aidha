import { canSaveManualTask, createBlankTask, createTaskOn, finalizeManualTask } from "../manualTask";

describe("createBlankTask", () => {
  it("is an undated, untitled task", () => {
    expect(createBlankTask()).toMatchObject({
      type: "task",
      title: "",
      datetime: null,
      date_certainty: "none",
      location: null,
      recurring: null,
      priority: null,
      duration_minutes: null,
    });
  });

  it("returns a fresh object each time", () => {
    expect(createBlankTask()).not.toBe(createBlankTask());
  });
});

describe("createTaskOn", () => {
  const now = new Date(2026, 11, 24, 16, 20);

  it("starts at 9 on a day ahead", () => {
    expect(createTaskOn(new Date(2027, 0, 5, 14), now)).toMatchObject({
      datetime: "2027-01-05T09:00:00",
      date_certainty: "exact",
    });
  });

  it("starts at the next full hour today, staying on today", () => {
    expect(createTaskOn(new Date(2026, 11, 24), now).datetime).toBe("2026-12-24T17:00:00");
    expect(createTaskOn(new Date(2026, 11, 24), new Date(2026, 11, 24, 23, 30)).datetime).toBe("2026-12-24T23:00:00");
  });

  it("has no date for a day gone by", () => {
    expect(createTaskOn(new Date(2026, 11, 23), now)).toEqual(createBlankTask());
  });
});

describe("canSaveManualTask", () => {
  it("needs a non-blank title", () => {
    expect(canSaveManualTask({ ...createBlankTask(), title: "" })).toBe(false);
    expect(canSaveManualTask({ ...createBlankTask(), title: "   " })).toBe(false);
    expect(canSaveManualTask({ ...createBlankTask(), title: "Pay rent" })).toBe(true);
  });
});

describe("finalizeManualTask", () => {
  it("trims the title", () => {
    expect(finalizeManualTask({ ...createBlankTask(), title: "  Pay rent  " }).title).toBe("Pay rent");
  });

  it("marks an undated task as 'whenever' with no deadline", () => {
    const done = finalizeManualTask({ ...createBlankTask(), title: "x" });
    expect(done.date_certainty).toBe("none");
    expect(done.requires_downtime).toBe(true);
  });

  it("marks a dated task exact and not 'whenever'", () => {
    const done = finalizeManualTask({ ...createBlankTask(), title: "x", datetime: "2026-11-20T09:00:00" });
    expect(done.date_certainty).toBe("exact");
    expect(done.requires_downtime).toBe(false);
  });

  it("keeps a duration only when there is a start time", () => {
    const withDate = finalizeManualTask({ ...createBlankTask(), title: "x", datetime: "2026-11-20T09:00:00", duration_minutes: 90 });
    const without = finalizeManualTask({ ...createBlankTask(), title: "x", duration_minutes: 90 });
    expect(withDate.duration_minutes).toBe(90);
    expect(without.duration_minutes).toBeNull();
  });

  it("keeps the fields the user set", () => {
    const done = finalizeManualTask({
      ...createBlankTask(),
      title: "Dentist",
      type: "event",
      datetime: "2026-11-20T15:00:00",
      location: { raw_text: "Midtown Dental", place_type: "none" },
      priority: "high",
      recurring: { frequency: "weekly", interval_detail: "day_of_week:friday" },
    });
    expect(done).toMatchObject({
      type: "event",
      location: { raw_text: "Midtown Dental" },
      priority: "high",
      recurring: { frequency: "weekly" },
    });
  });

  it("trims notes and stores blank notes as none", () => {
    expect(finalizeManualTask({ ...createBlankTask(), title: "x", notes: "  Bathing suit\nSunscreen  " }).notes).toBe(
      "Bathing suit\nSunscreen"
    );
    expect(finalizeManualTask({ ...createBlankTask(), title: "x", notes: "   \n " }).notes).toBeNull();
    expect(finalizeManualTask({ ...createBlankTask(), title: "x" }).notes).toBeNull();
  });

  it("clears AI-only fields", () => {
    const done = finalizeManualTask({ ...createBlankTask(), title: "x", needs_clarification: ["priority"], confirmation_note: "hi" });
    expect(done.needs_clarification).toEqual([]);
    expect(done.confirmation_note).toBeNull();
  });
});
