import { Animated, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSky } from "../lib/SkyContext";

// Three rows of clouds along the bottom, back to front. Neighbouring rows drift
// opposite ways.
const BANKS = [
  { bottom: 30, opacity: 0.45, reverse: true },
  { bottom: 2, opacity: 0.7, reverse: false },
  { bottom: -28, opacity: 1, reverse: true },
];
const DRIFT = 90;

function CloudBank({
  index,
  color,
  width,
  swing,
}: {
  index: number;
  color: string;
  width: number;
  swing: Animated.Value;
}) {
  const bank = BANKS[index];
  const translateX = swing.interpolate({
    inputRange: [0, 1],
    outputRange: bank.reverse ? [DRIFT / 2, -DRIFT / 2] : [-DRIFT / 2, DRIFT / 2],
  });
  // Uneven circles, overlapping, enough to cover the screen and the drift.
  const puffs = Array.from({ length: Math.ceil((width + DRIFT * 2) / 37) }, (_, i) => {
    const size = 58 + ((i * 29 + index * 17) % 44);
    return { size, left: i * 37 + index * 13 - DRIFT, bottom: -size * 0.3 + ((i * 11) % 16) };
  });

  return (
    <Animated.View style={[styles.bank, { bottom: bank.bottom, opacity: bank.opacity, transform: [{ translateX }] }]}>
      {puffs.map((puff, i) => (
        <View
          key={i}
          style={[
            styles.puff,
            {
              width: puff.size,
              height: puff.size,
              borderRadius: puff.size / 2,
              left: puff.left,
              bottom: puff.bottom,
              backgroundColor: color,
            },
          ]}
        />
      ))}
    </Animated.View>
  );
}

// The sun, or the moon at night: a soft-edged middle inside a halo that slowly
// swells and fades. Each fade ends in the same colour, fully clear, so the edge
// doesn't turn grey.
function Orb({ color, isMoon, swing }: { color: string; isMoon: boolean; swing: Animated.Value }) {
  const scale = swing.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.1] });
  const opacity = swing.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] });
  const halo = isMoon
    ? `${color}77 0%, ${color}33 35%, ${color}11 65%, ${color}00 100%`
    : `${color}EE 0%, ${color}88 28%, ${color}33 58%, ${color}00 100%`;
  // The moon keeps more of its shape than the sun.
  const middle = isMoon
    ? `#FFFFFF 0%, ${color} 68%, ${color}00 100%`
    : `#FFFFFF 0%, #FFF6D8 30%, ${color} 55%, ${color}00 100%`;

  return (
    <View style={styles.orb}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.halo,
          {
            opacity,
            transform: [{ scale }],
            experimental_backgroundImage: `radial-gradient(circle closest-side, ${halo})`,
          },
        ]}
      />
      <View
        style={[styles.core, { experimental_backgroundImage: `radial-gradient(circle closest-side, ${middle})` }]}
      />
    </View>
  );
}

// Stars twinkle in two groups, out of step.
function Stars({ group, width, height, swing }: { group: number; width: number; height: number; swing: Animated.Value }) {
  const opacity = swing.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
      {Array.from({ length: 18 }, (_, i) => {
        const n = i * 2 + group;
        return (
          <View
            key={i}
            style={[styles.star, { left: ((n * 137) % 97) * (width / 100), top: ((n * 53) % 67) * (height / 100) }]}
          />
        );
      })}
    </Animated.View>
  );
}

// Fills the screen behind everything else.
export default function SkyBackground() {
  const { sky, period, motion } = useSky();
  const { width, height } = useWindowDimensions();

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        StyleSheet.absoluteFill,
        styles.sky,
        {
          backgroundColor: sky.mid,
          experimental_backgroundImage: `linear-gradient(180deg, ${sky.top} 0%, ${sky.mid} 55%, ${sky.low} 100%)`,
        },
      ]}
    >
      {period === "night" &&
        motion.stars.map((swing, group) => (
          <Stars key={group} group={group} width={width} height={height} swing={swing} />
        ))}
      <Orb color={sky.orb} isMoon={period === "night"} swing={motion.glow} />
      {motion.banks.map((swing, index) => (
        <CloudBank key={index} index={index} color={sky.cloud} width={width} swing={swing} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sky: {
    overflow: "hidden",
  },
  // Sized for the halo, and centred where the middle should sit.
  orb: {
    position: "absolute",
    top: 16,
    right: -26,
    width: 240,
    height: 240,
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    borderRadius: 120,
  },
  core: {
    width: 52,
    height: 52,
  },
  bank: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 90,
  },
  puff: {
    position: "absolute",
  },
  star: {
    position: "absolute",
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: "#FFFFFF",
  },
});
