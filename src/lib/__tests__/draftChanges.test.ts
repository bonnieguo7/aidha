import { applyDraftPatch, draftReply, UPDATED_NOTE } from "../draftChanges";
import { createBlankTask } from "../manualTask";
import type { ParsedTask } from "../../types/task";

const draft = (over: Partial<ParsedTask> = {}): ParsedTask => ({
  ...createBlankTask(),
  title: "Dry cleaning",
  datetime: "2026-12-28T17:00:00",
  date_certainty: "exact",
  requires_downtime: false,
  confirmation_note: "I set that for 5pm.",
  ...over,
});

it("tells a yes or a never mind from a change", () => {
  for (const yes of ["yes", "Looks good!", "save it", "that’s right", "perfect thanks"]) expect(draftReply(yes)).toBe("save");
  for (const no of ["never mind", "Cancel", "forget it"]) expect(draftReply(no)).toBe("discard");
  for (const change of ["yes but at 6", "make it 6pm", "save it for Friday", "cancel the location", "ok make it high", "good at 5"]) {
    expect(draftReply(change)).toBeNull();
  }
});

describe("applying a change", () => {
  it("changes only what was asked, and replaces the old explanation", () => {
    const task = draft({ location: { raw_text: "Main St", place_type: "category" }, notes: "Ticket" });
    expect(applyDraftPatch(task, { datetime: "2026-12-28T18:00:00" })).toEqual({
      ...task,
      datetime: "2026-12-28T18:00:00",
      remind_on_arrival: false,
      confirmation_note: UPDATED_NOTE,
    });
  });

  it("says when nothing changed", () => {
    expect(applyDraftPatch(draft(), {})).toBeNull();
    expect(applyDraftPatch(draft(), { title: "Dry cleaning" })).toBeNull();
    expect(applyDraftPatch(draft(), { title: " " })).toBeNull();
  });

  it("works out the rest from the date", () => {
    expect(applyDraftPatch(draft({ duration_minutes: 30 }), { datetime: null })).toMatchObject({
      date_certainty: "none",
      requires_downtime: true,
      duration_minutes: null,
    });
    const undated = draft({ datetime: null, date_certainty: "none", requires_downtime: true });
    expect(applyDraftPatch(undated, { datetime: "2026-12-29T09:00:00" })).toMatchObject({
      date_certainty: "exact",
      requires_downtime: false,
    });
    // A booking reminder has a date but stays flexible.
    expect(applyDraftPatch(draft({ requires_downtime: true }), { datetime: "2026-12-29T09:00:00" })?.requires_downtime).toBe(true);
  });

  it("drops an arrival reminder along with its place", () => {
    const task = draft({ location: { raw_text: "work", place_type: "known_place" }, remind_on_arrival: true });
    expect(applyDraftPatch(task, { location: null })?.remind_on_arrival).toBe(false);
    expect(applyDraftPatch(task, { location: { raw_text: "home", place_type: "known_place" } })?.remind_on_arrival).toBe(true);
  });

  it("clears the question marks it answered", () => {
    const task = draft({ needs_clarification: ["location", "priority"] });
    expect(applyDraftPatch(task, { priority: "high" })?.needs_clarification).toEqual(["location"]);
  });
});
