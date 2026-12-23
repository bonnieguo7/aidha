import type { TaskRow } from "../../types/task";
import { groupDoneTasks, groupOpenTasks } from "../taskSections";

const now = new Date(2026, 11, 22, 12, 0);
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
const task = (title: string, over: Partial<TaskRow> = {}) =>
  ({ type: "task", title, datetime: null, priority: null, requires_downtime: false, duration_minutes: null, completed_at: null, ...over }) as TaskRow;
const titles = (sections: { title: string; data: TaskRow[] }[]) =>
  sections.map((s) => [s.title, s.data.map((t) => t.title)]);

it("groups open tasks by when they need doing, soonest first", () => {
  const sections = groupOpenTasks(
    [
      task("next week", { datetime: at(29, 9) }),
      task("tomorrow", { datetime: at(23, 0) }),
      task("tonight", { datetime: at(22, 23) }),
      task("this morning", { datetime: at(22, 9) }),
      task("last week", { datetime: at(15, 9) }),
      task("low"),
      task("high", { priority: "high" }),
    ],
    now
  );
  expect(titles(sections)).toEqual([
    ["Overdue", ["last week", "this morning"]],
    ["Today", ["tonight"]],
    ["Upcoming", ["tomorrow", "next week"]],
    ["Anytime", ["high", "low"]],
  ]);
});

it("never calls a flexible task, or one still going, overdue", () => {
  const sections = groupOpenTasks(
    [
      task("flexible", { datetime: at(15, 9), requires_downtime: true }),
      task("in progress", { datetime: at(22, 11), duration_minutes: 120 }),
    ],
    now
  );
  expect(titles(sections)).toEqual([
    ["Today", ["in progress"]],
    ["Anytime", ["flexible"]],
  ]);
});

it("lists archived tasks with the latest first", () => {
  const done = [task("older", { completed_at: at(1, 9) }), task("newer", { completed_at: at(20, 9) })];
  expect(titles(groupDoneTasks(done))).toEqual([["Completed", ["newer", "older"]]]);
  expect(groupDoneTasks([])).toEqual([]);
});
