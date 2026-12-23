import { canLeave, departureVerdict, postmarkLines, stampKindFor, tiltFor, type StampKind } from "../stamps";

describe("stampKindFor", () => {
  const cases: [string, StampKind][] = [
    ["Gym", "gym"],
    ["Go for a run", "gym"],
    ["Email the gym about my membership", "email"],
    ["Call the dentist", "call"],
    ["Dentist appointment", "health"],
    ["Wash my face", "selfcare"],
    ["Wash the dishes", "clean"],
    ["Wash the sheets", "laundry"],
    ["Pick up dry cleaning", "laundry"],
    ["Clean my room", "clean"],
    ["Pay rent", "money"],
    ["Buy groceries", "errand"],
    ["Return library books", "errand"],
    ["Make dinner", "cook"],
    ["Dinner with Sam", "social"],
    ["Read 20 minutes", "study"],
    ["Drink water", "health"],
    ["Fix lamp", "general"],
    // Parts of longer words don't count.
    ["Current textbook", "general"],
    ["Plan the parent brunette", "general"],
  ];
  test.each(cases)("%s -> %s", (title, kind) => expect(stampKindFor(title)).toBe(kind));
});

describe("departureVerdict", () => {
  const leaveBy = new Date("2026-12-22T08:42:00Z");
  test.each([
    ["2026-12-22T08:20:00Z", "onTime"],
    ["2026-12-22T08:42:59Z", "onTime"],
    ["2026-12-22T08:43:00Z", "close"],
    ["2026-12-22T08:50:30Z", "close"],
    ["2026-12-22T08:51:00Z", "late"],
  ])("leaving at %s is %s", (left, verdict) => expect(departureVerdict(leaveBy, new Date(left))).toBe(verdict));
});

describe("postmarkLines", () => {
  const at = new Date(2026, 11, 22, 8, 42).toISOString();
  it("shows the date on a completed item", () => {
    expect(postmarkLines({ id: "a", kind: "gym", title: "Gym", at })).toEqual(["DEC", "22"]);
  });
  it("shows the time and how it went on a departure", () => {
    expect(postmarkLines({ id: "a", kind: "left", title: "Class", at, verdict: "close" })).toEqual(["8:42", "CLOSE"]);
  });
});

describe("canLeave", () => {
  const leaveBy = "2026-12-22T09:00:00Z";
  const start = "2026-12-22T09:30:00Z";
  test.each([
    ["2026-12-22T08:29:00Z", false],
    ["2026-12-22T08:30:00Z", true],
    ["2026-12-22T09:45:00Z", true],
    ["2026-12-22T10:01:00Z", false],
  ])("at %s: %s", (now, expected) => expect(canLeave(leaveBy, start, new Date(now))).toBe(expected));
  it("is never offered without a leave-by time", () => {
    expect(canLeave(null, start, new Date(start))).toBe(false);
  });
});

it("tilts a stamp the same way every time, within the limit", () => {
  expect(tiltFor("abc", 4)).toBe(tiltFor("abc", 4));
  for (const id of ["a", "b", "some-long-id", "zz9"]) expect(Math.abs(tiltFor(id, 4))).toBeLessThanOrEqual(4);
});
