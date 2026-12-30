// The monthly puzzle's rules. A new city each month, and a piece of it for each
// task, habit check-in and on-time departure - except that something done several
// times a day ("8 cups of water") earns one piece, when the day's last is in.
// Pieces aren't stored - they're counted from what was done, so undoing
// something takes its piece back.

export type Level = "easy" | "medium" | "hard";

// `side` pieces across and down.
export const LEVELS: { id: Level; label: string; side: number }[] = [
  { id: "easy", label: "Easy", side: 5 },
  { id: "medium", label: "Medium", side: 7 },
  { id: "hard", label: "Hard", side: 10 },
];

const DEFAULT_LEVEL: Level = "medium";

// January first. The pictures are painted by scripts/render-puzzles.mjs.
export const CITIES = [
  { id: "sydney", name: "Sydney", country: "Australia" },
  { id: "paris", name: "Paris", country: "France" },
  { id: "amsterdam", name: "Amsterdam", country: "Netherlands" },
  { id: "tokyo", name: "Tokyo", country: "Japan" },
  { id: "london", name: "London", country: "England" },
  { id: "venice", name: "Venice", country: "Italy" },
  { id: "sanfrancisco", name: "San Francisco", country: "United States" },
  { id: "rio", name: "Rio de Janeiro", country: "Brazil" },
  { id: "rome", name: "Rome", country: "Italy" },
  { id: "istanbul", name: "Istanbul", country: "Türkiye" },
  { id: "cairo", name: "Cairo", country: "Egypt" },
  { id: "newyork", name: "New York", country: "United States" },
] as const;

export type CityId = (typeof CITIES)[number]["id"];

// A month as "2026-12", in local time.
export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthDate(key: string): Date {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1);
}

export function nextMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 1);
}

export function monthLabel(key: string): string {
  return monthDate(key).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export function cityFor(key: string) {
  return CITIES[monthDate(key).getMonth()];
}

// Kept on the account. `levels` holds each month the difficulty was changed, so
// earlier puzzles stay as they were. `finished` holds past months that were
// completed, so tidying up old tasks later can't undo them.
export interface PuzzleSettings {
  levels: Record<string, Level>;
  finished: string[];
}

export function readSettings(metadata: Record<string, unknown> | undefined): PuzzleSettings {
  const saved = (metadata?.puzzle ?? {}) as Partial<PuzzleSettings>;
  return { levels: saved.levels ?? {}, finished: saved.finished ?? [] };
}

export function levelFor(settings: PuzzleSettings, key: string): Level {
  const changed = Object.keys(settings.levels)
    .filter((month) => month <= key)
    .sort();
  const latest = changed[changed.length - 1];
  return latest ? settings.levels[latest] : DEFAULT_LEVEL;
}

export function sideFor(level: Level): number {
  return LEVELS.find((l) => l.id === level)!.side;
}

export function piecesIn(settings: PuzzleSettings, key: string): number {
  return sideFor(levelFor(settings, key)) ** 2;
}

export function countByMonth(times: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const time of times) {
    const key = monthKey(new Date(time));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

// The months whose puzzle is complete, newest first.
export function completedMonths(settings: PuzzleSettings, counts: Map<string, number>, current: string): string[] {
  const done = new Set(settings.finished);
  for (const [key, count] of counts) {
    if (key <= current && count >= piecesIn(settings, key)) done.add(key);
  }
  return [...done].sort().reverse();
}

// Past months completed but not yet written down as finished. The current month
// is left out: it can still be undone.
export function unrecordedMonths(settings: PuzzleSettings, counts: Map<string, number>, current: string): string[] {
  return completedMonths(settings, counts, current).filter((key) => key < current && !settings.finished.includes(key));
}

function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The order pieces turn up in: scattered, but the same every time for a month.
// Pieces are numbered left to right, top to bottom.
export function revealOrder(key: string, total: number): number[] {
  const random = seededRandom(`${key}:${total}`);
  const order = Array.from({ length: total }, (_, i) => i);
  for (let i = total - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// The jigsaw shape, in units of one piece. Each inner edge has a round knob that
// belongs to one of the two pieces and pokes into the other. The outlines in
// assets/puzzles/seams-*.png are drawn with the same numbers.
export const KNOB_RADIUS = 0.17;
const KNOB_OFFSET = KNOB_RADIUS * 0.7;

// Which way an edge's knob points. Must match scripts/render-puzzles.mjs.
function pointsForward(piece: number, below: boolean): boolean {
  let h = piece * 2 + (below ? 1 : 0) + 1;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) & 1) === 1;
}

export interface Knob {
  // Centre.
  x: number;
  y: number;
  // The piece it's part of, and the one it pokes into.
  owner: number;
  into: number;
}

export function knobs(side: number): Knob[] {
  const all: Knob[] = [];
  const add = (first: number, second: number, below: boolean) => {
    const forward = pointsForward(first, below);
    const offset = forward ? KNOB_OFFSET : -KNOB_OFFSET;
    const x = first % side;
    const y = Math.floor(first / side);
    all.push({
      x: below ? x + 0.5 : x + 1 + offset,
      y: below ? y + 1 + offset : y + 0.5,
      owner: forward ? first : second,
      into: forward ? second : first,
    });
  };
  for (let piece = 0; piece < side * side; piece++) {
    if (piece % side < side - 1) add(piece, piece + 1, false);
    if (piece < side * (side - 1)) add(piece, piece + side, true);
  }
  return all;
}
