import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";
import type { HabitIcon } from "../lib/habitLook";
import { playSuccessHaptic } from "../lib/haptics";
import { habitPalettes, radius, HabitColor, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import { useSky } from "../lib/SkyContext";

const KNOB = 28;
const BAR = 12;
const TROPHY = 30;
const MOVE_MS = 450;
const CONFETTI_PIECES = 12;
const CONFETTI_REACH = 34;

// Asked once and kept up to date, so a check-in doesn't have to wait for it.
let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((on) => (reduceMotion = on))
  .catch(() => {});
AccessibilityInfo.addEventListener("reduceMotionChanged", (on) => (reduceMotion = on));

// A habit's progress as a race: its icon moves along the bar to a trophy that
// waits, grey, past the end. Being done lights the trophy gold, with confetti
// the moment it happens.
export default function HabitBar({
  value,
  done,
  icon,
  color,
}: {
  // From 0 to 1.
  value: number;
  done: boolean;
  icon: HabitIcon;
  color: HabitColor;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [width, setWidth] = useState(0);
  const target = done ? 1 : Math.min(Math.max(value, 0), 1);
  const position = useRef(new Animated.Value(target)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const burst = useRef(new Animated.Value(1)).current;
  const wasDone = useRef(done);

  useEffect(() => {
    const finished = done && !wasDone.current;
    wasDone.current = done;
    if (finished) playSuccessHaptic();
    if (reduceMotion) {
      position.setValue(target);
      return;
    }
    const move = Animated.timing(position, {
      toValue: target,
      duration: MOVE_MS,
      easing: Easing.out(Easing.back(1.2)),
      useNativeDriver: true,
    });
    if (!finished) {
      move.start();
      return () => move.stop();
    }
    pop.setValue(0);
    burst.setValue(0);
    const win = Animated.parallel([
      move,
      Animated.sequence([
        // As the icon gets there.
        Animated.delay(MOVE_MS * 0.6),
        Animated.parallel([
          Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true }),
          Animated.timing(burst, { toValue: 1, duration: 800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        ]),
      ]),
    ]);
    win.start();
    return () => {
      win.stop();
      pop.setValue(1);
      burst.setValue(1);
    };
  }, [target, done, position, pop, burst]);

  const travel = Math.max(0, width - KNOB);
  const along = (from: number, to: number) =>
    position.interpolate({ inputRange: [0, 1], outputRange: [from, to], extrapolate: "clamp" });

  return (
    <View style={styles.lane} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View style={[styles.bar, { backgroundColor: color.soft }]}>
          {width > 0 && (
            <Animated.View
              style={[
                styles.fill,
                {
                  backgroundColor: color.strong,
                  // Slid in from the left, ending under the icon.
                  transform: [{ translateX: along(KNOB / 2 - width, KNOB / 2 + travel - width) }],
                },
              ]}
            />
          )}
        </View>
        {width > 0 && (
          <Animated.View
            style={[
              styles.knob,
              { borderColor: color.strong },
              { transform: [{ translateX: along(0, travel) }] },
            ]}
          >
            <MaterialCommunityIcons name={icon} size={16} color={color.strong} />
          </Animated.View>
        )}
      </View>
      <View style={styles.end}>
        <Animated.View
          style={[
            styles.trophy,
            done && styles.trophyWon,
            { transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] },
          ]}
        >
          <MaterialCommunityIcons
            name={done ? "trophy" : "trophy-outline"}
            size={19}
            color={done ? colors.onGold : colors.textMuted}
          />
        </Animated.View>
        {done && <Confetti burst={burst} />}
      </View>
    </View>
  );
}

// Bits thrown out from the trophy; gone once `burst` reaches 1.
function Confetti({ burst }: { burst: Animated.Value }) {
  const habitColors = habitPalettes[useSky().period];
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return Array.from({ length: CONFETTI_PIECES }, (_, i) => {
    const angle = (i / CONFETTI_PIECES) * 2 * Math.PI;
    const to = (distance: number) => burst.interpolate({ inputRange: [0, 1], outputRange: [0, distance] });
    return (
      <Animated.View
        key={i}
        style={[
          styles.bit,
          { backgroundColor: i % 4 === 0 ? colors.gold : habitColors[i % habitColors.length].strong },
          {
            opacity: burst.interpolate({ inputRange: [0, 0.05, 0.6, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: to(Math.cos(angle) * CONFETTI_REACH) },
              { translateY: to(Math.sin(angle) * CONFETTI_REACH) },
              { rotate: burst.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "200deg"] }) },
            ],
          },
        ]}
      />
    );
  });
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  lane: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    pointerEvents: "none",
  },
  track: {
    flex: 1,
    height: KNOB,
    justifyContent: "center",
  },
  bar: {
    height: BAR,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  fill: {
    flex: 1,
    borderRadius: radius.pill,
  },
  knob: {
    position: "absolute",
    left: 0,
    top: 0,
    width: KNOB,
    height: KNOB,
    borderRadius: radius.pill,
    borderWidth: 2,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  end: {
    width: TROPHY,
    height: TROPHY,
    alignItems: "center",
    justifyContent: "center",
  },
  trophy: {
    width: TROPHY,
    height: TROPHY,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  trophyWon: {
    backgroundColor: colors.gold,
  },
  bit: {
    position: "absolute",
    width: 6,
    height: 6,
    borderRadius: 2,
  },
});
