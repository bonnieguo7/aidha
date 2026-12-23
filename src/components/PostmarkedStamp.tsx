import { Animated, Image, Platform, StyleSheet, Text, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import { postmarkLines, tiltFor, type Stamp, type StampKind } from "../lib/stamps";

// The art comes from scripts/render-stamps.mjs.
const ART: Record<StampKind, ImageSourcePropType> = {
  gym: require("../../assets/stamps/gym.png"),
  clean: require("../../assets/stamps/clean.png"),
  laundry: require("../../assets/stamps/laundry.png"),
  errand: require("../../assets/stamps/errand.png"),
  email: require("../../assets/stamps/email.png"),
  call: require("../../assets/stamps/call.png"),
  study: require("../../assets/stamps/study.png"),
  health: require("../../assets/stamps/health.png"),
  cook: require("../../assets/stamps/cook.png"),
  money: require("../../assets/stamps/money.png"),
  selfcare: require("../../assets/stamps/selfcare.png"),
  social: require("../../assets/stamps/social.png"),
  general: require("../../assets/stamps/general.png"),
  left: require("../../assets/stamps/left.png"),
};
const POSTMARK = require("../../assets/stamps/postmark.png");

const ROSE = "#8C3F4B";
const BLUE = "#3F5E8E";
const GREEN = "#4B6B3A";
const PLUM = "#6C4D8A";
const INK: Record<StampKind, string> = {
  gym: ROSE,
  clean: GREEN,
  laundry: PLUM,
  errand: ROSE,
  email: BLUE,
  call: BLUE,
  study: PLUM,
  health: BLUE,
  cook: ROSE,
  money: ROSE,
  selfcare: PLUM,
  social: BLUE,
  general: ROSE,
  left: PLUM,
};

// The drawing's own grid: a 100x116 stamp with the postmark hanging off its top
// right corner.
const GRID_WIDTH = 116;
const GRID_HEIGHT = 124;

// A postage stamp with its postmark inked over the corner. Decorative: whatever
// shows it says in words what it's for.
export default function PostmarkedStamp({
  stamp,
  width,
  postmarkStyle,
}: {
  stamp: Stamp;
  width: number;
  // Animates the postmark on its own (see StampLanding).
  postmarkStyle?: Animated.WithAnimatedValue<StyleProp<ViewStyle>>;
}) {
  const u = width / GRID_WIDTH;
  const ink = INK[stamp.kind];
  const [first, second] = postmarkLines(stamp);
  const text = { color: ink, fontSize: 9 * u, lineHeight: 11 * u };

  return (
    <View
      style={{ width, height: GRID_HEIGHT * u }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image
        source={ART[stamp.kind]}
        style={{
          position: "absolute",
          left: 0,
          top: 8 * u,
          width: 100 * u,
          height: 116 * u,
          transform: [{ rotate: `${tiltFor(stamp.id, 3)}deg` }],
        }}
      />
      <Animated.View style={[{ position: "absolute", left: 28 * u, top: 2 * u, width: 88 * u, height: 50 * u }, postmarkStyle]}>
        <View style={{ flex: 1, transform: [{ rotate: `${tiltFor(`${stamp.id}-mark`, 5)}deg` }] }}>
          <Image source={POSTMARK} tintColor={ink} style={{ width: 88 * u, height: 50 * u, opacity: 0.9 }} />
          {/* Centered on the ring, which sits at (63, 25) in the postmark. */}
          <View style={[styles.lines, { left: 41 * u, top: 3 * u, width: 44 * u, height: 44 * u }]}>
            <Text style={[styles.text, text]} allowFontScaling={false}>
              {first}
            </Text>
            <Text
              style={[styles.text, text, stamp.verdict && { fontSize: 6.8 * u, lineHeight: 8 * u }]}
              allowFontScaling={false}
              numberOfLines={1}
            >
              {second}
            </Text>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  lines: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
    fontWeight: "700",
    textAlign: "center",
  },
});
