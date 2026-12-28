import { habitPalettes, palettes, type ColorName } from "../theme";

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

const PAGE = ["background", "surface", "surfaceAlt"] as const;
const pairs: [ColorName, readonly ColorName[]][] = [
  ["textPrimary", [...PAGE, "accentSoft"]],
  ["textSecondary", [...PAGE, "accentSoft"]],
  ["textMuted", PAGE],
  ["accent", [...PAGE, "accentSoft"]],
  ["warning", [...PAGE, "warningSoft"]],
  ["success", [...PAGE, "successSoft"]],
  ["danger", PAGE],
  ["onGold", ["gold"]],
  ["onSurfaceInverse", ["accent", "accentDark", "success"]],
];

describe.each(["dawn", "day", "dusk", "night"] as const)("at %s", (mode) => {
  const colors = palettes[mode];

  it.each(pairs.flatMap(([text, backs]) => backs.map((back) => [text, back] as const)))(
    "%s is readable on %s",
    (text, back) => {
      expect(contrast(colors[text], colors[back])).toBeGreaterThanOrEqual(4.5);
    }
  );

  it.each(habitPalettes[mode])("habit color $strong is readable on a card, and under a check", ({ strong }) => {
    expect(contrast(strong, colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.onSurfaceInverse, strong)).toBeGreaterThanOrEqual(4.5);
  });
});
