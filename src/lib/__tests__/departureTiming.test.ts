import { canLeave, departureVerdict } from "../departureTiming";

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
