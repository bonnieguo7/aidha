// Shared color palettes. The main color and the neutrals follow the sky: indigo
// at dawn, blue by day, sunset orange at dusk, moonlight at night. Colors that mean
// something (done, overdue, error, trophy) stay put. Screens get theirs from
// useColors() / useStyles(). Text keeps at least 4.5:1 contrast on every
// background it sits on, at every time of day (see __tests__/theme.test.ts).
export type SkyPeriod = "dawn" | "day" | "dusk" | "night";

// On cards and pages, while it's light out.
const meaningByDay = {
  // Amber - overdue, or something needs attention.
  warning: "#8A5520",
  warningSoft: "#F1DCC2",

  // Sage green - done, and nothing else.
  success: "#4C6B38",
  successSoft: "#DEE8D2",

  // Red - errors and destructive actions.
  danger: "#B3261E",
  dangerSoft: "#F4DAD8",

  // Gold - the trophy for a habit that's done, and nothing else.
  gold: "#F7D774",
  onGold: "#6B4700",
};

const day = {
  background: "#EFF4FA",
  surface: "#FFFFFF",
  surfaceAlt: "#F5F9FD",
  border: "#D9E4F0",

  textPrimary: "#1A2433",
  textSecondary: "#4C5A6D",
  textMuted: "#5F6C7F",
  onSurfaceInverse: "#FFFFFF",

  // The main color: buttons, links, active states, hero card.
  accent: "#1F63A8",
  accentDark: "#174F88",
  accentSoft: "#D9EAF9",

  ...meaningByDay,
};

export type ColorName = keyof typeof day;
export type Palette = Record<ColorName, string>;

const dawn: Palette = {
  ...day,
  background: "#F5F1F8",
  surfaceAlt: "#FAF7FC",
  border: "#E6DEEE",
  textPrimary: "#241E2E",
  textSecondary: "#5D536B",
  textMuted: "#6E647C",
  accent: "#3D4DB0",
  accentDark: "#31409A",
  accentSoft: "#E0E4F8",
};

const dusk: Palette = {
  ...day,
  background: "#F7F0F5",
  surfaceAlt: "#FBF6FA",
  border: "#EBDCE6",
  textPrimary: "#2A1C28",
  textSecondary: "#63505F",
  textMuted: "#745F6F",
  accent: "#A24408",
  accentDark: "#853706",
  accentSoft: "#FBE5D3",
};

const night: Palette = {
  background: "#15172B",
  surface: "#1F2240",
  surfaceAlt: "#272B4E",
  border: "#373C66",

  textPrimary: "#F1EFFF",
  textSecondary: "#C6C3E2",
  textMuted: "#ABA8CC",
  // Buttons turn pale at night, so what's written on them turns dark.
  onSurfaceInverse: "#141733",

  accent: "#D6E4FF",
  accentDark: "#E6EEFF",
  accentSoft: "#323C5C",

  warning: "#E8B774",
  warningSoft: "#43331F",

  success: "#A9CF8E",
  successSoft: "#2C3B2C",

  danger: "#FF9F97",
  dangerSoft: "#4A2430",

  gold: "#F7D774",
  onGold: "#6B4700",
};

export const palettes: Record<SkyPeriod, Palette> = { dawn, day, dusk, night };

export interface HabitColor {
  strong: string;
  soft: string;
}

// One for each habit on the Habits page. No green: that means done everywhere else.
const habitsByDay: readonly HabitColor[] = [
  { strong: "#2F6690", soft: "#DCEBF5" }, // blue
  { strong: "#A34E1B", soft: "#FAE3D3" }, // orange
  { strong: "#6A4C93", soft: "#EBE3F5" }, // purple
  { strong: "#A63D57", soft: "#FBE3E6" }, // rose
  { strong: "#2B6E63", soft: "#DBEEE9" }, // teal
  { strong: "#7A6200", soft: "#F5EBC4" }, // mustard
];

const habitsByNight: readonly HabitColor[] = [
  { strong: "#8FC3EA", soft: "#22385A" },
  { strong: "#F2A978", soft: "#48301F" },
  { strong: "#C3A8EC", soft: "#38295A" },
  { strong: "#F29DB0", soft: "#4A2438" },
  { strong: "#83CFC0", soft: "#1F3D3D" },
  { strong: "#E3C65A", soft: "#403717" },
];

export const habitPalettes: Record<SkyPeriod, readonly HabitColor[]> = {
  dawn: habitsByDay,
  day: habitsByDay,
  dusk: habitsByDay,
  night: habitsByNight,
};

// Text sizes. `micro` is only for dense grids (calendar, timeline, charts).
export const type = {
  micro: 12,
  caption: 13,
  body: 15,
  large: 17,
  title: 20,
  heading: 28,
} as const;

// Corner sizes: small for controls inside cards, medium for cards and inputs,
// large for bubbles and sheets, pill for buttons, chips and circles.
export const radius = {
  small: 8,
  medium: 14,
  large: 20,
  pill: 999,
} as const;
