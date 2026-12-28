import {
  cityFor,
  completedMonths,
  countByMonth,
  knobs,
  levelFor,
  monthKey,
  piecesIn,
  readSettings,
  revealOrder,
  unrecordedMonths,
} from "../puzzle";

const times = (year: number, month: number, count: number) =>
  Array.from({ length: count }, () => new Date(year, month - 1, 15, 12).toISOString());

it("has a city for each month, going round each year", () => {
  expect(cityFor("2026-12").name).toBe("New York");
  expect(cityFor("2027-01").name).toBe("Sydney");
  expect(cityFor("2028-01").name).toBe("Sydney");
});

it("names months in local time", () => {
  expect(monthKey(new Date(2027, 0, 1, 0, 0))).toBe("2027-01");
  expect(monthKey(new Date(2026, 11, 31, 23, 59))).toBe("2026-12");
});

describe("levelFor", () => {
  const settings = readSettings({ puzzle: { levels: { "2027-02": "hard", "2027-05": "easy" } } });
  test.each([
    ["2027-01", "medium"],
    ["2027-02", "hard"],
    ["2027-04", "hard"],
    ["2027-05", "easy"],
    ["2028-01", "easy"],
  ])("%s is %s", (month, level) => expect(levelFor(settings, month)).toBe(level));

  it("starts on medium, with 49 pieces", () => {
    expect(piecesIn(readSettings(undefined), "2026-12")).toBe(49);
  });
});

describe("finished puzzles", () => {
  const settings = readSettings({ puzzle: { levels: { "2026-12": "easy" }, finished: ["2026-10"] } });
  const counts = countByMonth([...times(2026, 11, 49), ...times(2026, 12, 25), ...times(2027, 1, 24)]);

  it("lists the complete months, newest first", () => {
    expect(completedMonths(settings, counts, "2027-01")).toEqual(["2026-12", "2026-11", "2026-10"]);
  });

  it("writes down past months only, and each once", () => {
    expect(unrecordedMonths(settings, counts, "2026-12")).toEqual(["2026-11"]);
  });
});

describe("revealOrder", () => {
  it("uses every piece once", () => {
    expect([...revealOrder("2026-12", 49)].sort((a, b) => a - b)).toEqual(Array.from({ length: 49 }, (_, i) => i));
  });
  it("is the same each time for a month, and different between months", () => {
    expect(revealOrder("2026-12", 25)).toEqual(revealOrder("2026-12", 25));
    expect(revealOrder("2026-12", 25)).not.toEqual(revealOrder("2027-01", 25));
  });
});

describe("knobs", () => {
  const all = knobs(5);
  it("puts one on every inner edge", () => {
    expect(all).toHaveLength(40);
  });
  it("joins neighbouring pieces", () => {
    for (const { owner, into } of all) {
      const across = Math.floor(owner / 5) === Math.floor(into / 5) && Math.abs(owner - into) === 1;
      expect(across || Math.abs(owner - into) === 5).toBe(true);
    }
  });
});
