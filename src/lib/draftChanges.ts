import { effectivePriority } from "./priority";
import type { ClarificationField, ParsedTask, TaskPatch } from "../types/task";

// Changing a draft - what Aidha came up with, not saved yet - by texting.

export const UPDATED_NOTE = "Done, here's how it looks now:";
export const UNCHANGED_NOTE = "I'm not sure what to change. Try something like \"make it 6pm\" or \"it's at Target\".";

const SAVE = /^(yes|yep|yeah|yup|ok|okay|perfect|great|correct|looks? (good|great|right)|that'?s (it|right|good|perfect)|all good|(please )?save( it| this| that)?|yes,? save it)( please| thanks| thank you)?[.!\s]*$/i;
const DISCARD = /^(never ?mind|nvm|cancel( it| this| that)?|discard( it| this| that)?|forget( about)? (it|this|that)|scrap (it|this|that))[.!\s]*$/i;

// A reply that settles the draft rather than changing it.
export function draftReply(text: string): "save" | "discard" | null {
  const trimmed = text.trim().replace(/’/g, "'");
  if (SAVE.test(trimmed)) return "save";
  return DISCARD.test(trimmed) ? "discard" : null;
}

// What the AI is told about the draft.
export function draftPayload(task: ParsedTask) {
  return {
    type: task.type,
    title: task.title,
    datetime: task.datetime,
    date_certainty: task.date_certainty,
    location: task.location,
    recurring: task.recurring,
    priority: effectivePriority(task),
    requires_downtime: task.requires_downtime,
    duration_minutes: task.duration_minutes,
    notes: task.notes ?? null,
    remind_on_arrival: Boolean(task.remind_on_arrival),
  };
}

const FLAG_FOR: [ClarificationField, keyof TaskPatch][] = [
  ["priority", "priority"],
  ["datetime", "datetime"],
  ["location", "location"],
  ["recurrence", "recurring"],
];

// The draft with the AI's changes made, or null if there weren't any. Whether
// it's tied to a time follows from the date rather than from the AI.
export function applyDraftPatch(task: ParsedTask, patch: TaskPatch): ParsedTask | null {
  const given = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as TaskPatch;
  if (!given.title?.trim()) delete given.title;
  const next: ParsedTask = { ...task, ...given };

  if (given.datetime === null) {
    next.date_certainty = given.date_certainty === "approximate" ? "approximate" : "none";
    next.requires_downtime = true;
    next.duration_minutes = null;
  } else if (given.datetime) {
    next.date_certainty = "exact";
    // One that had a date and stayed flexible (a booking reminder) still is.
    next.requires_downtime = task.datetime ? task.requires_downtime : false;
  } else {
    next.date_certainty = task.date_certainty;
    next.requires_downtime = task.requires_downtime;
  }
  next.remind_on_arrival = Boolean(next.location && next.remind_on_arrival);

  const isSame = JSON.stringify(draftPayload(next)) === JSON.stringify(draftPayload(task));
  if (isSame) return null;
  return {
    ...next,
    // Anything it explained was about the draft as it was.
    confirmation_note: UPDATED_NOTE,
    needs_clarification: task.needs_clarification.filter(
      (field) => !FLAG_FOR.some(([flag, key]) => flag === field && key in given)
    ),
  };
}
