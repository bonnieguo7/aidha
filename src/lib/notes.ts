const NOTES_PREVIEW_LENGTH = 100;

// Notes are one piece of text. Lines that start with "[ ]" or "[x]" are the
// checklist, shown with boxes to tick; everything else is free-form. An item
// with a reminder ends in " ^" and the id of the task that carries it.
export interface ChecklistItem {
  text: string;
  done: boolean;
  taskId?: string;
}

const ITEM = /^\[( |x|X)\] ?(.*?)(?: \^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?$/;
const LINK = / \^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseNotes(notes: string): { text: string; items: ChecklistItem[] } {
  const text: string[] = [];
  const items: ChecklistItem[] = [];
  for (const line of notes.split(/\r?\n/)) {
    const match = ITEM.exec(line);
    if (match) items.push({ done: match[1] !== " ", text: match[2], ...(match[3] ? { taskId: match[3] } : {}) });
    else text.push(line);
  }
  return { text: text.join("\n"), items };
}

// The free text is kept exactly as typed, so editing it never jumps.
export function serializeNotes(text: string, items: ChecklistItem[]): string {
  if (items.length === 0) return text;
  const list = items
    .map((item) => {
      const link = item.taskId ? ` ^${item.taskId}` : "";
      return `[${item.done ? "x" : " "}] ${item.text.replace(/\r?\n/g, " ")}${link}`;
    })
    .join("\n");
  return text ? `${text}\n${list}` : list;
}

// What gets saved: blank checklist lines and outer space are dropped.
export function tidyNotes(notes: string): string {
  const { text, items } = parseNotes(notes);
  return serializeNotes(
    text.trim(),
    items.filter((item) => item.text.trim())
  );
}

// The same checklist for the next time round: nothing ticked, no reminders.
export function freshChecklist(notes: string | null): string | null {
  if (!notes) return notes;
  const { text, items } = parseNotes(notes);
  return serializeNotes(
    text,
    items.map((item) => ({ text: item.text, done: false }))
  );
}

// A one-line preview of a task's notes for a notification, e.g. "Bathing suit,
// Sunscreen, Charger" from a list typed one item per line. List markers ("-",
// "*", "1.") are dropped, as are blank lines and ticked-off checklist items, and
// long notes are cut off with "…" - it's a reminder of what's left, not the
// whole thing.
export function notesPreview(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const items = notes
    .split(/\r?\n/)
    .filter((line) => !/^\[[xX]\]/.test(line))
    .map((line) => line.replace(LINK, "").replace(/^\[ \]|^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
  if (items.length === 0) return null;
  const text = items.join(", ");
  return text.length > NOTES_PREVIEW_LENGTH ? `${text.slice(0, NOTES_PREVIEW_LENGTH - 1).trimEnd()}…` : text;
}
