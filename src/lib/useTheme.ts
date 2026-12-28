import { useSky } from "./SkyContext";
import { palettes, type Palette } from "./theme";

// The colours for the time of day. A component that uses one asks for it here,
// so it's drawn again when the sky moves on.
export function useColors(): Palette {
  return palettes[useSky().period];
}

const made = new WeakMap<(colors: Palette) => unknown, WeakMap<Palette, unknown>>();

// Styles that use those colours, built once for each time of day.
export function useStyles<T>(makeStyles: (colors: Palette) => T): T {
  const colors = useColors();
  let byPalette = made.get(makeStyles);
  if (!byPalette) made.set(makeStyles, (byPalette = new WeakMap()));
  let styles = byPalette.get(colors) as T | undefined;
  if (!styles) byPalette.set(colors, (styles = makeStyles(colors)));
  return styles;
}
