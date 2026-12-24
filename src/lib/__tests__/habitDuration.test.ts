import { countdown, timerMinutes } from "../habitDuration";

const minutes = (title: string) => timerMinutes({ title });

describe("timerMinutes", () => {
  it("reads the time out of a habit's name", () => {
    expect(minutes("Tidy up for 10 minutes")).toBe(10);
    expect(minutes("Meditate 5 min")).toBe(5);
    expect(minutes("30-minute walk")).toBe(30);
    expect(minutes("Practice piano 1 hour 15 minutes")).toBe(75);
    expect(minutes("Study 1.5 hrs")).toBe(90);
  });

  it("offers none where a timer makes no sense", () => {
    expect(minutes("Drink 8 glasses of water")).toBeNull();
    expect(minutes("Walk 10,000 steps")).toBeNull();
    expect(minutes("Run 100m")).toBeNull();
    expect(minutes("Sleep 8 hours")).toBeNull();
    expect(minutes("No screens 1 hour before bed")).toBeNull();
    expect(minutes("Work 8 hours")).toBeNull();
    expect(timerMinutes({ title: "Rest 30 minutes", health_metric: "sleep_hours" })).toBeNull();
  });
});

describe("countdown", () => {
  it("shows minutes and seconds, and hours when there are some", () => {
    expect(countdown(10 * 60_000)).toBe("10:00");
    expect(countdown(65_400)).toBe("1:06");
    expect(countdown(3_720_000)).toBe("1:02:00");
    expect(countdown(0)).toBe("0:00");
  });
});
