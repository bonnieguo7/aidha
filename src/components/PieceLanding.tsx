import * as Haptics from "expo-haptics";
import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from "react-native";
import PuzzleBoard, { pieceFrame, PuzzlePiece } from "./PuzzleBoard";
import { cityFor, monthKey, monthLabel, revealOrder } from "../lib/puzzle";
import { radius, type, type Palette } from "../lib/theme";
import { useStyles } from "../lib/useTheme";

const HOLD_MS = 1100;
const BOARD = 240;

// Same guard as useCompleteAnimation: no buzz rather than an error when the
// native module isn't in this build.
function thunk() {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  } catch {
    // Not linked - ignore.
  }
}

export interface EarnedPiece {
  month: string;
  side: number;
  // Pieces in place, including the new ones.
  count: number;
  // How many of those are new. None once the puzzle was already full.
  added: number;
}

// The moment something is finished: the puzzle comes up, the new piece drops into
// place, and it all fades away. Never takes touches. Mount it with a new key each time.
export default function PieceLanding({ earned, onDone }: { earned: EarnedPiece; onDone: () => void }) {
  const styles = useStyles(makeStyles);
  const { month, side, count, added } = earned;
  const total = side * side;
  const pieces = revealOrder(month, total).slice(count - added, count);
  const city = cityFor(month).name;
  const completes = added > 0 && count === total;
  const place = month === monthKey(new Date()) ? city : `${city} · ${monthLabel(month)}`;
  const title = completes
    ? `${city} is complete!`
    : added === 0
      ? "Puzzle complete"
      : added === 1
        ? `Piece ${count} of ${total}`
        : `${added} new pieces`;
  const detail = completes
    ? "Added to your passport"
    : added === 0
      ? `${place} is already in your passport`
      : added === 1
        ? place
        : `${count} of ${total} · ${place}`;

  const appear = useRef(new Animated.Value(0)).current;
  const land = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    let cancelled = false;
    let animation: Animated.CompositeAnimation | null = null;
    let buzz: ReturnType<typeof setTimeout> | undefined;

    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (cancelled) return;
        if (reduceMotion) {
          appear.setValue(1);
          land.setValue(1);
          thunk();
        } else {
          buzz = setTimeout(thunk, 180 + 200 + 300);
        }
        const leave = [
          Animated.delay(completes ? HOLD_MS * 2 : HOLD_MS),
          Animated.timing(fade, { toValue: 0, duration: 240, useNativeDriver: true }),
        ];
        animation = Animated.sequence(
          reduceMotion
            ? leave
            : [
                Animated.timing(appear, { toValue: 1, duration: 180, useNativeDriver: true }),
                Animated.delay(200),
                Animated.timing(land, { toValue: 1, duration: 320, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }),
                ...leave,
              ]
        );
        animation.start(({ finished }) => {
          if (finished) onDoneRef.current();
        });
      });

    return () => {
      cancelled = true;
      clearTimeout(buzz);
      animation?.stop();
    };
  }, [appear, land, fade, completes]);

  return (
    <View style={[StyleSheet.absoluteFill, styles.wrap]}>
      <Animated.View
        accessibilityLiveRegion="polite"
        style={[
          styles.card,
          {
            opacity: Animated.multiply(appear, fade),
            transform: [{ scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
          },
        ]}
      >
        <View style={{ width: BOARD, height: BOARD }}>
          <PuzzleBoard month={month} side={side} count={count - added} size={BOARD} />
          {pieces.map((piece) => (
            <Animated.View
              key={piece}
              style={[
                styles.piece,
                pieceFrame(piece, side, BOARD),
                {
                  opacity: land.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: "clamp" }),
                  transform: [
                    { scale: land.interpolate({ inputRange: [0, 1], outputRange: [2.4, 1] }) },
                    { rotate: land.interpolate({ inputRange: [0, 1], outputRange: ["-18deg", "0deg"] }) },
                  ],
                },
              ]}
            >
              <PuzzlePiece month={month} side={side} piece={piece} size={BOARD} />
            </Animated.View>
          ))}
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </Animated.View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.large,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  piece: {
    position: "absolute",
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
  },
  title: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
    marginTop: 12,
  },
  detail: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
