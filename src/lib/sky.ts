// The sky behind the app, which follows the time of day.

import { palettes, type Palette, type SkyPeriod } from "./theme";

export type { SkyPeriod };

// Text straight on the sky takes `ink` or `muted`. Anything in another colour
// (errors, links, delete) sits on one of these white patches.
export const skyChip = (colors: Palette) =>
  ({
    backgroundColor: colors.surface,
    borderRadius: 8,
    overflow: "hidden",
    padding: 10,
  }) as const;

export interface Sky {
  // Top, middle and bottom of the sky.
  top: string;
  mid: string;
  low: string;
  cloud: string;
  // Sun or moon.
  orb: string;
  // Text written straight on the sky. Dawn and day are light with dark text;
  // dusk and night are deep enough for white all the way down, so that text
  // stays readable wherever it scrolls to.
  ink: string;
  muted: string;
  isDark: boolean;
  // The chosen tab and the others, on a tab bar the colour of the clouds.
  tabActive: string;
  tabInactive: string;
}

export const skies: Record<SkyPeriod, Sky> = {
  dawn: {
    top: "#B9C6F0",
    mid: "#F3C6C8",
    low: "#FFE3C2",
    cloud: "#FFF4F0",
    orb: "#FFC97A",
    ink: "#2B2233",
    muted: "#3F3247",
    isDark: false,
    tabActive: palettes.dawn.accent,
    tabInactive: palettes.dawn.textSecondary,
  },
  day: {
    top: "#8CC4F5",
    mid: "#BFE0FA",
    low: "#EAF4FC",
    cloud: "#FFFFFF",
    orb: "#FFD95C",
    ink: "#172A3D",
    muted: "#1F3A52",
    isDark: false,
    tabActive: palettes.day.accent,
    tabInactive: palettes.day.textSecondary,
  },
  dusk: {
    top: "#3E3270",
    mid: "#7E3F74",
    low: "#A44E5E",
    cloud: "#8F4468",
    orb: "#FFB25C",
    ink: "#FFFFFF",
    muted: "#F8ECF4",
    isDark: true,
    tabActive: "#FFD9A0",
    tabInactive: "#F8ECF4",
  },
  night: {
    top: "#0B1030",
    mid: "#1B2352",
    low: "#3A3766",
    cloud: "#2A3060",
    orb: "#EDEBFF",
    ink: "#F3F1FF",
    muted: "#D3D0EE",
    isDark: true,
    tabActive: palettes.night.accent,
    tabInactive: "#9C9AC6",
  },
};

export function skyPeriod(date: Date): SkyPeriod {
  const hour = date.getHours();
  if (hour >= 5 && hour < 10) return "dawn";
  if (hour >= 10 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "dusk";
  return "night";
}

export function greeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 5) return "Still up?";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

// A time that falls in each period, for looking at them while developing.
export const sampleTimes: Record<SkyPeriod, number> = { dawn: 7, day: 13, dusk: 18, night: 23 };
