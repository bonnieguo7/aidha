import glyphs from "@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/MaterialCommunityIcons.json";
import { automaticIcon, habitColorsFor, habitIcon, ICON_CHOICES } from "../habitLook";
import { HABIT_SUGGESTIONS } from "../habitSuggestions";
import { habitPalettes } from "../theme";

describe("habitIcon", () => {
  it.each([
    ["Drink 8 glasses of water", "cup-water"],
    ["Water the plants", "leaf"],
    ["Walk 10,000 steps", "walk"],
    ["Take the dog for a walk", "dog-side"],
    ["No screens an hour before bed", "cellphone-off"],
    ["Clean the bathroom", "shower"],
    ["Practice piano", "music"],
    ["Be nicer to Kevin", "star-four-points"],
  ])("%s", (title, icon) => {
    expect(habitIcon({ title })).toBe(icon);
  });

  it("goes by what Health measures, whatever the name", () => {
    expect(habitIcon({ title: "Move more", health_metric: "steps" })).toBe("walk");
  });

  it("knows every suggested habit", () => {
    for (const { draft } of HABIT_SUGGESTIONS.flatMap((g) => g.habits)) {
      expect(habitIcon({ title: draft.title })).not.toBe("star-four-points");
    }
  });
});

const habitColors = habitPalettes.day;

describe("habitColorsFor", () => {
  const ids = Array.from({ length: 14 }, (_, i) => `habit-${i}`);

  it("repeats none until all are used", () => {
    const got = habitColorsFor(ids);
    expect(new Set(got.slice(0, habitColors.length)).size).toBe(habitColors.length);
    expect(new Set(got.slice(habitColors.length, 2 * habitColors.length)).size).toBe(habitColors.length);
  });

  it("leaves the rest alone when one is added", () => {
    expect(habitColorsFor(ids).slice(0, 13)).toEqual(habitColorsFor(ids.slice(0, 13)));
  });
});

describe("choosing an icon", () => {
  it("wins over the name until it's taken back", () => {
    expect(habitIcon({ title: "Drink water", icon: "cat" })).toBe("cat");
    expect(habitIcon({ title: "Drink water", health_metric: "steps", icon: "cat" })).toBe("cat");
    expect(automaticIcon({ title: "Drink water", icon: "cat" })).toBe("cup-water");
    expect(habitIcon({ title: "Drink water", icon: null })).toBe("cup-water");
  });

  it("goes by the name for one this version doesn't have", () => {
    expect(habitIcon({ title: "Drink water", icon: "from-the-future" })).toBe("cup-water");
  });

  it("offers each once, and only ones that exist", () => {
    expect(new Set(ICON_CHOICES.map((c) => c.icon)).size).toBe(ICON_CHOICES.length);
    for (const { icon } of ICON_CHOICES) expect(glyphs).toHaveProperty([icon]);
  });

  it("can offer every icon a name leads to", () => {
    const offered = ICON_CHOICES.map((c) => c.icon);
    for (const title of ["Read", "Tidy up", "Call mom", "Vitamins", "Yoga", "Study", "Save money", "Tea", "Anything"]) {
      expect(offered).toContain(habitIcon({ title }));
    }
  });
});
