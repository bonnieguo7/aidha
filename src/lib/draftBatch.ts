// Several drafts made from one message, waiting to be saved together.
import type { ParsedTask } from "../types/task";

const COMMON = new Set(["with", "from", "this", "that", "your", "some", "take", "make", "call", "book", "go"]);

const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

// Which draft a typed change is about: the one other draft it names, otherwise
// the one that's selected.
export function draftFor(text: string, drafts: Pick<ParsedTask, "title">[], focus: number): number {
  const said = new Set(words(text));
  const named = drafts.flatMap((draft, i) =>
    words(draft.title).some((w) => w.length >= 3 && !COMMON.has(w) && said.has(w)) ? [i] : []
  );
  return named.length === 1 ? named[0] : focus;
}

export function batchIntro(count: number): string {
  return `Got ${count === 2 ? "both" : `all ${count}`}. Use the arrows to flip through.`;
}
