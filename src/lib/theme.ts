// Shared color palette - warm cream/rose, used across every screen so the app
// reads as one consistent system instead of per-screen one-off hex values.
// Text colors keep at least 4.5:1 contrast on every background they sit on
// (see __tests__/theme.test.ts).
export const colors = {
  background: "#F6F1EA",
  surface: "#FFFFFF",
  surfaceAlt: "#FBF7F2",
  border: "#EAE0D6",

  textPrimary: "#241E1B",
  textSecondary: "#6B5C53",
  textMuted: "#786960",
  onSurfaceInverse: "#FFFFFF",

  // Rose/maroon - primary brand accent (buttons, links, active states, hero card).
  accent: "#96414E",
  accentDark: "#7C3440",
  accentSoft: "#F4D9DA",

  // Amber - overdue, or something needs attention.
  warning: "#8A5520",
  warningSoft: "#F1DCC2",

  // Sage green - done, and nothing else.
  success: "#4C6B38",
  successSoft: "#DEE8D2",

  // Red - errors and destructive actions. Kept clear of the rose accent.
  danger: "#B3261E",
  dangerSoft: "#F4DAD8",

  // Gold - the trophy for a habit that's done, and nothing else.
  gold: "#F7D774",
  onGold: "#6B4700",
} as const;

export interface HabitColor {
  strong: string;
  soft: string;
}

// One for each habit on the Habits page. No green: that means done everywhere else.
export const habitColors: readonly HabitColor[] = [
  { strong: "#2F6690", soft: "#DCEBF5" }, // blue
  { strong: "#A34E1B", soft: "#FAE3D3" }, // orange
  { strong: "#6A4C93", soft: "#EBE3F5" }, // purple
  { strong: "#A63D57", soft: "#FBE3E6" }, // rose
  { strong: "#2B6E63", soft: "#DBEEE9" }, // teal
  { strong: "#7A6200", soft: "#F5EBC4" }, // mustard
];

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
