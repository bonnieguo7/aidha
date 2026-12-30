import { skies, skyPeriod, type SkyPeriod } from "../sky";

// The project has no Node types; these two exist under Jest.
declare const require: (id: string) => any;
declare const __dirname: string;
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

// The lock screen card can't import anything, so it carries its own copy of the
// sky. This catches the two drifting apart.
const source: string = readFileSync(join(__dirname, "..", "liveActivity.tsx"), "utf8");
const rows = (source.split("\n") as string[]).filter((line) => line.includes('{ top: "#'));
const periods: SkyPeriod[] = ["dawn", "day", "dusk", "night"];

it("has the app's sky colours for each time of day", () => {
  expect(rows).toHaveLength(periods.length);
  periods.forEach((period, i) => {
    const { top, mid, low, orb, ink, muted, isDark } = skies[period];
    const expected = `top: "${top}", mid: "${mid}", low: "${low}", orb: "${orb}", ink: "${ink}", muted: "${muted}", scheme: "${isDark ? "dark" : "light"}"`;
    expect(rows[i]).toContain(expected);
  });
});

it("changes sky at the same hours as the app", () => {
  const at = (hour: number) => skyPeriod(new Date(2026, 0, 1, hour));
  expect([4, 5, 9, 10, 16, 17, 19, 20].map(at)).toEqual(["night", "dawn", "dawn", "day", "day", "dusk", "dusk", "night"]);
  expect(source).toContain("hour >= 5 && hour < 10");
  expect(source).toContain("hour >= 10 && hour < 17");
  expect(source).toContain("hour >= 17 && hour < 20");
});
