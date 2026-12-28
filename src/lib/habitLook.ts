import type { MaterialCommunityIcons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import type { HealthMetric } from "../types/habit";
import { habitPalettes, type HabitColor } from "./theme";

// How a habit looks on the Habits page: an icon from its name and a color of its own.

export type HabitIcon = ComponentProps<typeof MaterialCommunityIcons>["name"];

const DEFAULT_ICON: HabitIcon = "star-four-points";

const METRIC_ICONS: Record<HealthMetric, HabitIcon> = {
  steps: "walk",
  exercise_minutes: "run",
  strength_workout: "dumbbell",
  sleep_hours: "sleep",
};

// The first match wins, so the more particular come first.
const ICONS: [RegExp, HabitIcon][] = [
  [/\b(no|less|limit|avoid) (screens?|phone|social media|scrolling)\b/i, "cellphone-off"],
  [/\b(quit|stop|no) (smok|vap)/i, "smoking-off"],
  [/\bdog\b/i, "dog-side"],
  [/\b(teeth|floss|toothbrush)/i, "toothbrush"],
  [/\b(water|hydrat\w*)\b(?! (the )?(plants?|garden|flowers?))/i, "cup-water"],
  [/\b(plants?|garden\w*|flowers?)\b/i, "leaf"],
  [/\b(coffee|tea)\b/i, "coffee-outline"],
  [/\b(meditat\w*|breath\w*|mindful\w*)\b/i, "meditation"],
  [/\b(yoga|stretch\w*|pilates)\b/i, "yoga"],
  [/\b(gym|strength|weights?|lift\w*|push-?ups?)\b/i, "dumbbell"],
  [/\bswim/i, "swim"],
  [/\b(bike|biking|cycl\w*)\b/i, "bike"],
  [/\b(run|running|jog\w*|exercise|workout|cardio)\b/i, "run"],
  [/\b(walk\w*|steps|hik\w*)\b/i, "walk"],
  [/\b(sleep|bed|nap)\b/i, "sleep"],
  [/\bread(ing)?\b/i, "book-open-variant"],
  [/\b(journal\w*|writ\w*|diary|gratitude)\b/i, "pencil"],
  [/\b(shower|bath|bathroom)\b/i, "shower"],
  [/\b(clean\w*|tidy\w*|declutter|laundry|vacuum|dishes)\b/i, "broom"],
  [/\b(call|phone|text)\b/i, "phone"],
  [/\b(family|friends?|mom|dad)\b/i, "heart-outline"],
  [/\b(vitamins?|pills?|meds|medicine|medication)\b/i, "pill"],
  [/\b(piano|guitar|violin|sing\w*|music|instrument)\b/i, "music"],
  [/\b(language|spanish|french|duolingo)\b/i, "translate"],
  [/\b(study\w*|homework|learn\w*)\b/i, "school-outline"],
  [/\b(sav(e|ing)|budget|spend\w*)\b/i, "cash"],
  [/\b(eat|fruits?|vegetables?|veggies|meals?|cook\w*|breakfast|lunch|dinner)\b/i, "food-apple"],
];

// The icons to choose from, and what a screen reader calls each.
export const ICON_CHOICES: readonly { icon: HabitIcon; label: string }[] = [
  { icon: "star-four-points", label: "Sparkle" },
  { icon: "heart-outline", label: "Heart" },
  { icon: "emoticon-happy-outline", label: "Smile" },
  { icon: "fire", label: "Fire" },
  { icon: "white-balance-sunny", label: "Sun" },
  { icon: "weather-night", label: "Moon" },
  { icon: "cup-water", label: "Water" },
  { icon: "food-apple", label: "Apple" },
  { icon: "silverware-fork-knife", label: "Fork and knife" },
  { icon: "coffee-outline", label: "Coffee" },
  { icon: "pill", label: "Pill" },
  { icon: "toothbrush", label: "Toothbrush" },
  { icon: "walk", label: "Walking" },
  { icon: "run", label: "Running" },
  { icon: "bike", label: "Bike" },
  { icon: "swim", label: "Swimming" },
  { icon: "dumbbell", label: "Dumbbell" },
  { icon: "yoga", label: "Yoga" },
  { icon: "meditation", label: "Meditation" },
  { icon: "sleep", label: "Sleep" },
  { icon: "book-open-variant", label: "Book" },
  { icon: "pencil", label: "Pencil" },
  { icon: "school-outline", label: "Graduation cap" },
  { icon: "translate", label: "Languages" },
  { icon: "music", label: "Music" },
  { icon: "palette-outline", label: "Paint palette" },
  { icon: "camera-outline", label: "Camera" },
  { icon: "laptop", label: "Laptop" },
  { icon: "broom", label: "Broom" },
  { icon: "shower", label: "Shower" },
  { icon: "leaf", label: "Leaf" },
  { icon: "dog-side", label: "Dog" },
  { icon: "cat", label: "Cat" },
  { icon: "phone", label: "Phone" },
  { icon: "cellphone-off", label: "Phone off" },
  { icon: "smoking-off", label: "No smoking" },
  { icon: "cash", label: "Money" },
  { icon: "account-group-outline", label: "People" },
];

// The one picked for this habit; null if none was, or this version doesn't have it.
export function chosenIcon(habit: { icon?: string | null }): HabitIcon | null {
  return ICON_CHOICES.find((choice) => choice.icon === habit.icon)?.icon ?? null;
}

type Look = { title: string; health_metric?: HealthMetric | null; icon?: string | null };

export function habitIcon(habit: Look): HabitIcon {
  return chosenIcon(habit) ?? automaticIcon(habit);
}

export function automaticIcon(habit: Look): HabitIcon {
  if (habit.health_metric) return METRIC_ICONS[habit.health_metric];
  return ICONS.find(([pattern]) => pattern.test(habit.title))?.[1] ?? DEFAULT_ICON;
}

function hash(text: string): number {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

// A color for each habit, in order. Each has one its id leads to, so it keeps it
// from day to day; one already taken gives the next free, so none repeats until
// all are used.
export function habitColorsFor(ids: string[], habitColors = habitPalettes.day): HabitColor[] {
  let free = [...habitColors];
  return ids.map((id) => {
    if (free.length === 0) free = [...habitColors];
    const start = hash(id) % habitColors.length;
    for (let i = 0; ; i++) {
      const color = habitColors[(start + i) % habitColors.length];
      if (!free.includes(color)) continue;
      free = free.filter((c) => c !== color);
      return color;
    }
  });
}
