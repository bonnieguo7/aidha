import { Circle, HStack, Image, ProgressView, Rectangle, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import {
  activityBackgroundTint,
  environment,
  font,
  foregroundStyle,
  frame,
  labelsHidden,
  lineLimit,
  monospacedDigit,
  multilineTextAlignment,
  offset,
  padding,
  progressViewStyle,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import Constants from "expo-constants";
import { addPushToStartTokenListener, createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import { pushTargetForBundle } from "./pushTarget";
import { supabase } from "./supabase";

// Kept minimal and serializable - this crosses into native
// ActivityAttributes/ContentState, and its field names/casing must match
// what the start-live-activities edge function sends as "content-state" in
// the APNs push-to-start payload (see that function's sendPushToStart).
export interface DepartureActivityProps {
  taskTitle: string;
  locationLabel: string | null;
  eventTimeIso: string;
  leavingByIso: string;
  // How long the trip takes, and how it was worked out. Missing from servers
  // that don't send them yet.
  travelMinutes?: number | null;
  travelMode?: "transit" | "driving" | "walking" | null;
}

function DepartureActivityView(props: DepartureActivityProps, device: LiveActivityEnvironment) {
  "widget";
  // Everything used here is defined here: the "widget" directive sends only
  // this function's body to the widget extension, so module-level helpers and
  // constants aren't there (confirmed on device: "Can't find variable:
  // formatTime" when it lived at module scope). For the same reason nothing
  // from "@expo/ui" may be imported under another name: the extension only
  // knows the original one, and draws a black box.
  function formatTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  const leavingBy = new Date(props.leavingByIso);

  // The app's sky (src/lib/sky.ts) at the time you need to leave.
  const hour = leavingBy.getHours();
  const sky =
    hour >= 5 && hour < 10
      ? { top: "#B9C6F0", mid: "#F3C6C8", low: "#FFE3C2", orb: "#FFC97A", ink: "#2B2233", muted: "#3F3247", scheme: "light" as const, symbol: "sunrise.fill" as const }
      : hour >= 10 && hour < 17
        ? { top: "#8CC4F5", mid: "#BFE0FA", low: "#EAF4FC", orb: "#FFD95C", ink: "#172A3D", muted: "#1F3A52", scheme: "light" as const, symbol: "sun.max.fill" as const }
        : hour >= 17 && hour < 20
          ? { top: "#3E3270", mid: "#7E3F74", low: "#A44E5E", orb: "#FFB25C", ink: "#FFFFFF", muted: "#F8ECF4", scheme: "dark" as const, symbol: "sunset.fill" as const }
          : { top: "#0B1030", mid: "#1B2352", low: "#3A3766", orb: "#EDEBFF", ink: "#F3F1FF", muted: "#D3D0EE", scheme: "dark" as const, symbol: "moon.stars.fill" as const };

  const minutes = props.travelMinutes;
  const duration =
    typeof minutes === "number" && minutes > 0
      ? minutes < 60
        ? `${minutes} min`
        : `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ""}`
      : null;
  const travel = duration ? `${duration} to get there` : null;
  const travelSymbol =
    props.travelMode === "walking"
      ? ("figure.walk" as const)
      : props.travelMode === "driving"
        ? ("car.fill" as const)
        : props.travelMode === "transit"
          ? ("tram.fill" as const)
          : ("clock.fill" as const);

  // Text/ProgressView's timerInterval ticks live on-device with no further
  // pushes needed - "lower" just anchors the ring's 0%/100% ends, so use the
  // moment this push-to-start window opened (15 min before leaving_by, see
  // RECHECK_WINDOW_START_MINUTES in the start-live-activities edge function)
  // rather than "now" at render time, which would jump the ring on every
  // re-render instead of filling smoothly.
  const windowStart = new Date(leavingBy.getTime() - 15 * 60_000);
  const countdown = { lower: windowStart, upper: leavingBy };

  // A circular ProgressView(timerInterval:) already renders its own live
  // countdown number inside the ring in a Live Activity context - an extra
  // overlaid Text(timerInterval:) on top of it produced two overlapping
  // copies of the same ticking number on device.
  const ring = (size: number, color: string) => (
    <ProgressView
      timerInterval={countdown}
      countsDown
      modifiers={[progressViewStyle("circular"), tint(color), foregroundStyle(color), frame({ width: size, height: size })]}
    />
  );

  // One line of the card. Every line sets its colour: the default follows the
  // phone's light or dark mode, not the sky behind it.
  const line = (text: string, size: number, color: string, weight: "regular" | "semibold" | "bold" = "regular") => (
    <Text modifiers={[font({ size, weight }), foregroundStyle(color), lineLimit(1)]}>{text}</Text>
  );

  const placeAndTime = [props.locationLabel, formatTime(props.eventTimeIso)].filter(Boolean).join(" · ");

  // The server marks the card stale at the time to leave, and the phone redraws
  // it on its own: from then it counts up how late you are.
  const isLate = device?.isStale === true;
  const eventTime = new Date(props.eventTimeIso);
  const lateUntil = eventTime > leavingBy ? eventTime : new Date(leavingBy.getTime() + 60 * 60_000);
  const late = { lower: leavingBy, upper: lateUntil };

  // A timer takes all the width it's offered, so it's given a fixed one.
  const lateClock = (size: number, color: string, width: number) => (
    <Text
      timerInterval={late}
      countsDown={false}
      modifiers={[
        font({ size, weight: "bold" }),
        foregroundStyle(color),
        monospacedDigit(),
        multilineTextAlignment("trailing"),
        frame({ width, alignment: "trailing" }),
      ]}
    />
  );

  const lateBanner = (
    <VStack alignment="leading" spacing={8} modifiers={[padding({ all: 16 })]}>
      <HStack>
        <VStack alignment="leading" spacing={3}>
          <HStack spacing={5}>
            <Image systemName={sky.symbol} size={13} color={sky.ink} />
            {line("Leave now", 13, sky.muted, "semibold")}
          </HStack>
          {line(props.taskTitle, 19, sky.ink, "bold")}
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={0}>
          {lateClock(30, sky.ink, 108)}
          {line("past leave time", 11, sky.muted)}
        </VStack>
      </HStack>
      <ProgressView
        timerInterval={late}
        countsDown={false}
        modifiers={[progressViewStyle("linear"), tint("#E8703A"), labelsHidden()]}
      />
      <HStack spacing={4}>
        {line(`Leave by ${formatTime(props.leavingByIso)}`, 12, sky.muted)}
        <Spacer />
        {duration && <Image systemName={travelSymbol} size={12} color={sky.ink} />}
        {duration && line(duration, 12, sky.ink, "semibold")}
        <Spacer />
        {line(`Starts ${formatTime(props.eventTimeIso)}`, 12, sky.muted)}
      </HStack>
    </VStack>
  );

  return {
    banner: (
      <ZStack
        modifiers={[frame({ height: 136 }), activityBackgroundTint(sky.mid), environment("colorScheme", sky.scheme)]}
      >
        <Rectangle
          modifiers={[
            foregroundStyle({
              type: "linearGradient",
              colors: [sky.top, sky.mid, sky.low],
              startPoint: { x: 0.5, y: 0 },
              endPoint: { x: 0.5, y: 1 },
            }),
          ]}
        />
        {/* The sun or moon's glow, behind the ring. Colours are #RRGGBBAA. */}
        <Circle
          modifiers={[
            foregroundStyle({
              type: "radialGradient",
              colors: [sky.orb, `${sky.orb}66`, `${sky.orb}00`],
              center: { x: 0.5, y: 0.5 },
              startRadius: 10,
              endRadius: 85,
            }),
            frame({ width: 170, height: 170 }),
            offset({ x: 110, y: -50 }),
          ]}
        />
        {isLate ? lateBanner : (
        <HStack spacing={12} modifiers={[padding({ all: 16 })]}>
          <VStack alignment="leading" spacing={3}>
            <HStack spacing={5}>
              <Image systemName={sky.symbol} size={13} color={sky.ink} />
              {line(`Leave by ${formatTime(props.leavingByIso)}`, 13, sky.muted, "semibold")}
            </HStack>
            {line(props.taskTitle, 19, sky.ink, "bold")}
            {line(placeAndTime, 13, sky.muted)}
            {travel && (
              <HStack spacing={5} modifiers={[padding({ top: 4 })]}>
                <Image systemName={travelSymbol} size={13} color={sky.ink} />
                {line(travel, 13, sky.ink, "semibold")}
              </HStack>
            )}
          </VStack>
          <Spacer />
          {ring(78, sky.ink)}
        </HStack>
        )}
      </ZStack>
    ),
    // CarPlay and Apple Watch, where there's no room for the sky.
    bannerSmall: (
      <VStack alignment="leading" modifiers={[padding({ all: 10 })]}>
        <Text modifiers={[font({ weight: "bold", size: 14 }), lineLimit(1)]}>{props.taskTitle}</Text>
        <Text modifiers={[font({ size: 13 }), lineLimit(1)]}>
          {[isLate ? "Leave now" : `Leave by ${formatTime(props.leavingByIso)}`, travel].filter(Boolean).join(" · ")}
        </Text>
      </VStack>
    ),
    compactLeading: <Image systemName={sky.symbol} color={sky.orb} />,
    compactTrailing: isLate ? (
      lateClock(14, sky.orb, 52)
    ) : (
      <Text timerInterval={countdown} countsDown modifiers={[monospacedDigit(), foregroundStyle(sky.orb)]} />
    ),
    minimal: <Image systemName={sky.symbol} color={sky.orb} />,
    expandedLeading: (
      <VStack modifiers={[padding({ all: 12 })]}>
        <Image systemName={sky.symbol} color={sky.orb} />
        <Text modifiers={[font({ size: 12 })]}>{isLate ? "Leave now" : "Leaving soon"}</Text>
      </VStack>
    ),
    expandedTrailing: isLate ? lateClock(24, sky.orb, 88) : ring(68, sky.orb),
    expandedBottom: (
      <VStack spacing={2} modifiers={[padding({ all: 12 })]}>
        <Text modifiers={[font({ weight: "bold" }), lineLimit(1)]}>{props.taskTitle}</Text>
        <Text modifiers={[font({ size: 13 }), lineLimit(1)]}>{placeAndTime}</Text>
        {travel && <Text modifiers={[font({ size: 13 }), foregroundStyle(sky.orb)]}>{travel}</Text>}
      </VStack>
    ),
  };
}

// Wrapped defensively, same reasoning as registerPushToStartListener below:
// this runs unconditionally at module load (AuthContext imports this file),
// so on a dev-client build that predates the expo-widgets native module,
// this must not throw and take down every screen with it.
export const DepartureLiveActivity = (() => {
  try {
    return createLiveActivity("DepartureActivity", DepartureActivityView);
  } catch (err) {
    console.error("liveActivity: createLiveActivity unavailable", err);
    return null;
  }
})();

// Takes the card off the lock screen once the user has left, so it doesn't turn
// into "Leave now" behind them. A card can't be asked which task it's for, so
// this only acts when this task's is due (they start 15 minutes before leaving_by)
// and only one is showing.
export async function dismissDepartureCard(leavingByIso: string | null): Promise<void> {
  if (!leavingByIso || new Date(leavingByIso).getTime() - Date.now() > 15 * 60_000) return;
  try {
    const cards = DepartureLiveActivity?.getInstances() ?? [];
    if (cards.length === 1) await cards[0].end("immediate");
  } catch (err) {
    console.error("liveActivity: couldn't dismiss the card", err);
  }
}

// Registers this app for remote push-to-start and upserts its token to
// Supabase - the server (start-live-activities edge function, run on a
// cron) uses it to start a Live Activity even if the app isn't open, once a
// task's leaving_by is 15 minutes out. Call once per signed-in session (see
// AuthContext); safe to call repeatedly since it just upserts. Returns an
// unsubscribe function.
export function registerPushToStartListener(): () => void {
  // expo-widgets' native module isn't in a dev-client build until that
  // build is rebuilt with this plugin included - guard the same way the
  // rest of this app treats risky native calls (see getCurrentUserLocation)
  // so a stale build degrades to "no Live Activity yet" instead of crashing
  // every screen that mounts AuthProvider.
  try {
    const subscription = addPushToStartTokenListener(async (event) => {
      const token = event.activityPushToStartToken;
      if (!token) return;

      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return;

      const bundleId = Constants.expoConfig?.ios?.bundleIdentifier;
      if (!bundleId) return;

      // One row per app (dev build and TestFlight build each keep their own),
      // stamped with when it was last seen - the server pushes to the app
      // opened most recently.
      const { error } = await supabase.from("live_activity_tokens").upsert(
        {
          user_id: userData.user.id,
          push_to_start_token: token,
          ...pushTargetForBundle(bundleId),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,bundle_id" }
      );
      if (error) console.error("liveActivity: failed to persist push-to-start token", error);
    });

    return () => subscription.remove();
  } catch (err) {
    console.error("liveActivity: push-to-start registration unavailable", err);
    return () => {};
  }
}
