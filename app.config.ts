import type { ConfigContext, ExpoConfig } from "expo/config";

// Set by eas.json's "development"/"development-device" build profiles (see
// their "env" block) - never set for "preview"/"production", so those keep
// app.json's plain values untouched.
const IS_DEV = process.env.APP_VARIANT === "development";

// Google OAuth clients (type "iOS") for reading Google Calendar - public ids, not
// secrets. A client is tied to one bundle identifier, so the dev build and the
// TestFlight/App Store build each have their own. Without one, the app just
// hides "Connect Google Calendar". The server accepts the same two
// (the GOOGLE_IOS_CLIENT_IDS function secret).
const GOOGLE_IOS_CLIENT_ID: string = IS_DEV
  ? "450088553058-kfljlq8i68prl7s2ugka17o2ogs6mak3.apps.googleusercontent.com"
  : "450088553058-hflp23i7fqh0jh05lcn8fi8dab89qmqq.apps.googleusercontent.com";

// A dev-client build and a production/TestFlight build sharing one bundle
// identifier register the same custom URL scheme for the dev-client QR code
// deep link - iOS then has two installed apps claiming it and silently picks
// one, with no way to control which. Giving dev builds their own identifier
// (and a distinguishable name) makes them a genuinely separate app on the
// device instead of an ambiguous, visually-identical duplicate.
export default ({ config }: ConfigContext): ExpoConfig => {
  // app.json (the static base config) always supplies every field ExpoConfig
  // requires - ConfigContext's own type just can't express that guarantee,
  // since in principle a dynamic config could be the *only* config file.
  const base = config as ExpoConfig;
  // Google sends the sign-in back to the app on a URL scheme made from the
  // client id, reversed, so the app has to be built to answer to it.
  const googleScheme = GOOGLE_IOS_CLIENT_ID
    ? `com.googleusercontent.apps.${GOOGLE_IOS_CLIENT_ID.replace(/\.apps\.googleusercontent\.com$/, "")}`
    : null;
  return {
    ...base,
    ...(googleScheme ? { scheme: googleScheme } : {}),
    extra: { ...base.extra, ...(GOOGLE_IOS_CLIENT_ID ? { googleIosClientId: GOOGLE_IOS_CLIENT_ID } : {}) },
    name: IS_DEV ? `${base.name} (Dev)` : base.name,
    ios: {
      ...base.ios,
      bundleIdentifier: IS_DEV ? `${base.ios?.bundleIdentifier}.dev` : base.ios?.bundleIdentifier,
    },
  };
};
