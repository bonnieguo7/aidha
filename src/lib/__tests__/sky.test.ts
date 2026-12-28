import { greeting, skies, skyPeriod } from "../sky";

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const at = (hour: number) => new Date(2026, 11, 26, hour);

describe("skyPeriod", () => {
  it("follows the clock", () => {
    expect([4, 5, 9, 10, 16, 17, 19, 20].map((h) => skyPeriod(at(h)))).toEqual([
      "night",
      "dawn",
      "dawn",
      "day",
      "day",
      "dusk",
      "dusk",
      "night",
    ]);
  });
});

describe("greeting", () => {
  it("matches the hour", () => {
    expect([3, 8, 13, 19].map((h) => greeting(at(h)))).toEqual([
      "Still up?",
      "Good morning",
      "Good afternoon",
      "Good evening",
    ]);
  });
});

// Text scrolls over the whole sky, so it has to read against every part of it.
describe.each(Object.entries(skies))("text on the %s sky", (_, sky) => {
  it.each(["top", "mid", "low", "cloud"] as const)("is readable over the %s colour", (part) => {
    expect(contrast(sky.ink, sky[part])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(sky.muted, sky[part])).toBeGreaterThanOrEqual(4.5);
  });
});

it.each(Object.entries(skies))("the tabs are readable on the %s tab bar", (_, sky) => {
  expect(contrast(sky.tabActive, sky.cloud)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(sky.tabInactive, sky.cloud)).toBeGreaterThanOrEqual(4.5);
});
