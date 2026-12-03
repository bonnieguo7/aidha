import type { TaskRow } from "../types/task";
import { DEFAULT_EVENT_MINUTES } from "./duration";
import type { ExternalEvent } from "./externalEvents";

export const MINUTES_PER_DAY = 24 * 60;

// A block needs a length to be visible on the grid. An event or task uses its
// own duration when it has one; otherwise an event reads as an hour
// (DEFAULT_EVENT_MINUTES) and a timed task as a short half-hour slot.
const TASK_MINUTES = 30;
// A "leave by" block shorter than this would be too thin to read or tap.
const MIN_TRAVEL_MINUTES = 15;

export function getDayBounds(date: Date): { start: Date; end: Date } {
  return {
    start: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
    end: new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1),
  };
}

// Where `moment` falls on the day's 24-hour grid, as minutes past midnight in
// local clock time (so it lines up with the hour labels even on a daylight-
// saving day). Moments outside the day clamp to its edges.
export function dayMinutes(moment: Date, dayStart: Date, dayEnd: Date): number {
  if (moment < dayStart) return 0;
  if (moment >= dayEnd) return MINUTES_PER_DAY;
  return moment.getHours() * 60 + moment.getMinutes();
}

// A calendar event this short would be too thin to read or tap.
const MIN_EXTERNAL_MINUTES = 15;

export type BlockKind = "event" | "task" | "travel";

interface Span {
  id: string;
  startMinutes: number;
  endMinutes: number;
}

// One of Aidha's own tasks or events, or an event from the phone's calendar.
export type DayBlock = Span &
  ({ kind: BlockKind; task: TaskRow } | { kind: "external"; external: ExternalEvent });

// The blocks for timed calendar events touching the day, clipped to it. All-day
// events don't belong on the hour grid and are left out.
export function buildExternalBlocks(events: ExternalEvent[], dayStart: Date, dayEnd: Date): DayBlock[] {
  return events
    .filter((e) => !e.allDay && new Date(e.start) < dayEnd && new Date(e.end) >= dayStart)
    .filter((e) => new Date(e.end) > dayStart || new Date(e.start) >= dayStart)
    .map((external) => {
      const startMinutes = dayMinutes(new Date(external.start), dayStart, dayEnd);
      const endMinutes = Math.max(dayMinutes(new Date(external.end), dayStart, dayEnd), startMinutes + MIN_EXTERNAL_MINUTES);
      return {
        id: external.id,
        kind: "external" as const,
        external,
        startMinutes,
        endMinutes: Math.min(endMinutes, MINUTES_PER_DAY),
      };
    });
}

// Turns a day's tasks into the blocks drawn on the grid: one block per timed
// task/event, plus a "leave by" travel block leading up to any event that has
// a computed departure time.
export function buildDayBlocks(tasks: TaskRow[], dayStart: Date, dayEnd: Date): DayBlock[] {
  const blocks: DayBlock[] = [];

  for (const task of tasks) {
    if (!task.datetime) continue;
    const start = new Date(task.datetime);
    if (Number.isNaN(start.getTime()) || start < dayStart || start >= dayEnd) continue;

    const startMinutes = dayMinutes(start, dayStart, dayEnd);
    const length = task.duration_minutes ?? (task.type === "event" ? DEFAULT_EVENT_MINUTES : TASK_MINUTES);
    blocks.push({
      id: task.id,
      kind: task.type === "event" ? "event" : "task",
      task,
      startMinutes,
      endMinutes: Math.min(startMinutes + length, MINUTES_PER_DAY),
    });

    // Done or already past - a departure reminder for it is no longer useful.
    if (task.is_completed || !task.leaving_by) continue;
    const leaveBy = new Date(task.leaving_by);
    if (Number.isNaN(leaveBy.getTime()) || leaveBy >= start) continue;

    const travelStart = dayMinutes(leaveBy, dayStart, dayEnd);
    blocks.push({
      id: `${task.id}:travel`,
      kind: "travel",
      task,
      startMinutes: travelStart,
      endMinutes: Math.max(startMinutes, travelStart + MIN_TRAVEL_MINUTES),
    });
  }

  return blocks;
}

export type PositionedBlock = DayBlock & {
  column: number;
  columnCount: number;
};

// Side-by-side layout for overlapping blocks, the way a calendar app does it:
// blocks that overlap (directly or through a chain of others) form a cluster,
// each takes the leftmost column free at its start, and everything in the
// cluster shares the cluster's column count as its width divisor. Blocks that
// merely touch (one ends exactly when the next starts) don't overlap.
export function layoutBlocks(blocks: DayBlock[]): PositionedBlock[] {
  const sorted = [...blocks].sort(
    (a, b) => a.startMinutes - b.startMinutes || b.endMinutes - a.endMinutes
  );

  const positioned: PositionedBlock[] = [];
  let cluster: { block: DayBlock; column: number }[] = [];
  let columnEnds: number[] = [];
  let clusterEnd = -Infinity;

  const closeCluster = () => {
    for (const { block, column } of cluster) {
      positioned.push({ ...block, column, columnCount: columnEnds.length });
    }
    cluster = [];
    columnEnds = [];
    clusterEnd = -Infinity;
  };

  for (const block of sorted) {
    if (cluster.length > 0 && block.startMinutes >= clusterEnd) closeCluster();

    let column = columnEnds.findIndex((end) => end <= block.startMinutes);
    if (column === -1) {
      column = columnEnds.length;
      columnEnds.push(block.endMinutes);
    } else {
      columnEnds[column] = block.endMinutes;
    }

    cluster.push({ block, column });
    clusterEnd = Math.max(clusterEnd, block.endMinutes);
  }
  closeCluster();

  return positioned;
}

export interface BlockGeometry {
  top: number;
  height: number;
  left: number;
  width: number;
}

// Pixel box for a positioned block inside a grid `gridWidth` wide, leaving
// `gap` pixels between neighbouring blocks.
export function blockGeometry(
  block: PositionedBlock,
  pxPerMinute: number,
  gridWidth: number,
  gap = 2
): BlockGeometry {
  const columnWidth = gridWidth / block.columnCount;
  return {
    top: block.startMinutes * pxPerMinute,
    height: Math.max((block.endMinutes - block.startMinutes) * pxPerMinute - gap, 1),
    left: block.column * columnWidth,
    width: Math.max(columnWidth - gap, 1),
  };
}
