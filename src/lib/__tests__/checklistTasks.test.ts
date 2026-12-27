jest.mock("../supabase", () => ({ supabase: {} }));
jest.mock("../habitReminders", () => ({ refreshHabitReminders: jest.fn() }));
jest.mock("../syncDueNotification", () => ({ syncDueNotification: jest.fn() }));
jest.mock("../notifications", () => ({ cancelNotification: jest.fn() }));

import { matchTasks } from "../checklistTasks";

const id = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("matchTasks", () => {
  it("ticks and unticks items to agree with their tasks", () => {
    expect(matchTasks(`[ ] Hotel ^${id}`, new Map([[id, { is_completed: true }]]))).toBe(`[x] Hotel ^${id}`);
    expect(matchTasks(`[x] Hotel ^${id}`, new Map([[id, { is_completed: false }]]))).toBe(`[ ] Hotel ^${id}`);
  });

  it("leaves plain items, and ones whose task is gone, as they were", () => {
    const notes = `Hi\n[x] Socks\n[ ] Hotel ^${id}`;
    expect(matchTasks(notes, new Map())).toBe(notes);
  });
});
