import { describeToday, upcomingDays } from "../../../supabase/functions/_shared/dateContext";

describe("describeToday", () => {
  it("names the weekday", () => {
    expect(describeToday("2026-11-28T13:25:00")).toBe("Saturday, November 28, 2026");
    expect(describeToday("2026-11-30T00:00:00")).toBe("Monday, November 30, 2026");
    expect(describeToday("not a date")).toBeNull();
  });
});

describe("upcomingDays", () => {
  it("lists the coming days with their weekdays, across a month end", () => {
    const days = upcomingDays("2026-11-28T13:25:00", 8);
    expect(days[0]).toBe("Saturday 2026-11-28 (today)");
    expect(days[1]).toBe("Sunday 2026-11-29 (tomorrow)");
    expect(days[2]).toBe("Monday 2026-11-30");
    expect(days[6]).toBe("Friday 2026-12-04");
    expect(days).toHaveLength(8);
  });

  it("isn't thrown off by daylight saving", () => {
    // US clocks change on 2026-11-01.
    expect(upcomingDays("2026-10-31T23:30:00", 3)).toEqual([
      "Saturday 2026-10-31 (today)",
      "Sunday 2026-11-01 (tomorrow)",
      "Monday 2026-11-02",
    ]);
  });
});
