import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Appearance, AppState, Easing, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { greeting, sampleTimes, skies, skyPeriod, type Sky, type SkyPeriod } from "./sky";

const PERIODS: SkyPeriod[] = ["dawn", "day", "dusk", "night"];

// What moves. Every screen draws its own sky from these same values, so the
// clouds are in the same place on all of them and don't jump between screens.
export interface SkyMotion {
  banks: [Animated.Value, Animated.Value, Animated.Value];
  glow: Animated.Value;
  stars: [Animated.Value, Animated.Value];
}

interface SkyState {
  period: SkyPeriod;
  sky: Sky;
  greeting: string;
  // Moves on to the next time of day, and back to the real one after a full turn.
  preview: () => void;
  motion: SkyMotion;
}

const SkyContext = createContext<SkyState | null>(null);

function useReducedMotion(): boolean {
  const [isReduced, setIsReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setIsReduced);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setIsReduced);
    return () => subscription.remove();
  }, []);
  return isReduced;
}

// A value that goes back and forth between 0 and 1 for as long as `isOn`.
function useSwing(seconds: number, isOn: boolean): Animated.Value {
  const [value] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    if (!isOn) return;
    const to = (toValue: number) =>
      Animated.timing(value, {
        toValue,
        duration: seconds * 1000,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      });
    const loop = Animated.loop(Animated.sequence([to(1), to(0)]));
    loop.start();
    return () => loop.stop();
  }, [value, seconds, isOn]);
  return value;
}

export function SkyProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(() => new Date());
  const [picked, setPicked] = useState<SkyPeriod | null>(null);
  const isMoving = !useReducedMotion();

  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 60_000);
    // Timers don't run while the app is in the background.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") tick();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  const motion: SkyMotion = {
    banks: [useSwing(24, isMoving), useSwing(19, isMoving), useSwing(15, isMoving)],
    glow: useSwing(5, isMoving),
    stars: [useSwing(2.5, isMoving), useSwing(3.7, isMoving)],
  };

  const shown = picked ? new Date(new Date(now).setHours(sampleTimes[picked])) : now;
  const period = skyPeriod(shown);
  const sky = skies[period];

  // At night the cards, sheets, keyboard and pickers all go dark (see theme.ts).
  useLayoutEffect(() => {
    Appearance.setColorScheme(period === "night" ? "dark" : "light");
  }, [period]);

  return (
    <SkyContext.Provider
      value={{
        period,
        sky,
        greeting: greeting(shown),
        preview: () => {
          const next = PERIODS[(PERIODS.indexOf(period) + 1) % PERIODS.length];
          setPicked(next === skyPeriod(now) ? null : next);
        },
        motion,
      }}
    >
      {/* React Native stops an animation once nothing is showing it, as happens
          between one set of screens and the next. These keep hold of each. */}
      {[...motion.banks, motion.glow, ...motion.stars].map((value, i) => (
        <Animated.View key={i} style={[styles.anchor, { opacity: value }]} />
      ))}
      <View style={styles.app}>{children}</View>
      {/* Dark skies need light status bar text. */}
      <StatusBar style={sky.isDark ? "light" : "dark"} />
    </SkyContext.Provider>
  );
}

export function useSky(): SkyState {
  const state = useContext(SkyContext);
  if (!state) throw new Error("useSky needs a SkyProvider above it");
  return state;
}

const styles = StyleSheet.create({
  app: {
    flex: 1,
  },
  anchor: {
    position: "absolute",
    width: 0,
    height: 0,
  },
});
