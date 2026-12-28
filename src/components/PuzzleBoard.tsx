import { useMemo } from "react";
import { Image, StyleSheet, View } from "react-native";
import { cityFor, KNOB_RADIUS, knobs, revealOrder, type Knob } from "../lib/puzzle";
import { CITY_ART, SEAM_ART } from "../lib/puzzleArt";
import { useColors } from "../lib/useTheme";

// How strongly the picture shows through where pieces are still missing.
const GHOST = 0.14;

// A month's puzzle with `count` of its pieces in place.
export default function PuzzleBoard({ month, side, count, size }: { month: string; side: number; count: number; size: number }) {
  const colors = useColors();
  const total = side * side;
  const cell = size / side;
  const art = CITY_ART[cityFor(month).id];
  const complete = count >= total;

  const { missing, holes, tabs } = useMemo(() => {
    const have = new Set(revealOrder(month, total).slice(0, count));
    const all = knobs(side);
    return {
      missing: Array.from({ length: total }, (_, i) => i).filter((i) => !have.has(i)),
      holes: all.filter((k) => !have.has(k.owner) && have.has(k.into)),
      tabs: all.filter((k) => have.has(k.owner) && !have.has(k.into)),
    };
  }, [month, side, total, count]);

  return (
    <View style={[styles.board, { width: size, height: size }]}>
      <Image source={art} style={{ width: size, height: size }} fadeDuration={0} />
      {!complete && (
        <>
          {missing.map((i) => (
            <View
              key={i}
              style={[
                styles.absolute,
                {
                  left: (i % side) * cell,
                  top: Math.floor(i / side) * cell,
                  width: cell + 0.5,
                  height: cell + 0.5,
                  backgroundColor: colors.surfaceAlt,
                },
              ]}
            />
          ))}
          {holes.map((k) => (
            <View
              key={`${k.owner}-${k.into}`}
              style={[styles.absolute, circle(k, cell), { backgroundColor: colors.surfaceAlt }]}
            />
          ))}
          {tabs.map((k) => (
            <KnobArt key={`${k.owner}-${k.into}`} knob={k} cell={cell} size={size} month={month} />
          ))}
          <Image source={art} style={[styles.absolute, { width: size, height: size, opacity: GHOST }]} fadeDuration={0} />
        </>
      )}
      <Image
        source={SEAM_ART[side]}
        style={[styles.absolute, { width: size, height: size, opacity: complete ? 0.6 : 1 }]}
        fadeDuration={0}
      />
    </View>
  );
}

function circle(knob: Knob, cell: number) {
  const r = KNOB_RADIUS * cell;
  return { left: knob.x * cell - r, top: knob.y * cell - r, width: r * 2, height: r * 2, borderRadius: r };
}

// The part of the picture inside one knob. `originX` and `originY` are where the
// view holding it starts on the board.
function KnobArt({
  knob,
  cell,
  size,
  month,
  originX = 0,
  originY = 0,
}: {
  knob: Knob;
  cell: number;
  size: number;
  month: string;
  originX?: number;
  originY?: number;
}) {
  const { left, top, width, height, borderRadius } = circle(knob, cell);
  return (
    <View style={[styles.absolute, styles.clip, { left: left - originX, top: top - originY, width, height, borderRadius }]}>
      <Image
        source={CITY_ART[cityFor(month).id]}
        style={[styles.absolute, { left: -left, top: -top, width: size, height: size }]}
        fadeDuration={0}
      />
    </View>
  );
}

// Where one piece sits on the board, with room around it for its knobs.
export function pieceFrame(piece: number, side: number, size: number) {
  const cell = size / side;
  const margin = cell * KNOB_RADIUS * 1.7;
  return {
    left: (piece % side) * cell - margin,
    top: Math.floor(piece / side) * cell - margin,
    width: cell + margin * 2,
    height: cell + margin * 2,
  };
}

// One piece on its own, to drop onto the board. Fill a view placed at
// pieceFrame() with it.
export function PuzzlePiece({ month, side, piece, size }: { month: string; side: number; piece: number; size: number }) {
  const cell = size / side;
  const x = (piece % side) * cell;
  const y = Math.floor(piece / side) * cell;
  const frame = pieceFrame(piece, side, size);
  return (
    <>
      <View style={[styles.absolute, styles.clip, { left: x - frame.left, top: y - frame.top, width: cell, height: cell }]}>
        <Image
          source={CITY_ART[cityFor(month).id]}
          style={[styles.absolute, { left: -x, top: -y, width: size, height: size }]}
          fadeDuration={0}
        />
      </View>
      {knobs(side)
        .filter((k) => k.owner === piece)
        .map((k) => (
          <KnobArt key={k.into} knob={k} cell={cell} size={size} month={month} originX={frame.left} originY={frame.top} />
        ))}
    </>
  );
}

const styles = StyleSheet.create({
  board: {
    borderRadius: 12,
    overflow: "hidden",
  },
  absolute: {
    position: "absolute",
  },
  clip: {
    overflow: "hidden",
  },
});
