// Signing in to Aidha with Google: Google vouches for who the user is with an ID
// token, which Supabase trades for a session. This asks only for name and email;
// reading the calendar is a separate connection (see googleCalendar.ts).
import { DISCOVERY, googleClientId, googleRedirectUri, signInLibraries } from "./googleCalendar";
import { supabase } from "./supabase";

// Whether this build can offer it at all.
export function googleSignInAvailable(): boolean {
  return Boolean(googleClientId() && signInLibraries());
}

const FAILED = "Couldn't sign in with Google. Please try again.";

// Resolves to what to tell the user, or null if it worked or they backed out.
export async function signInWithGoogle(): Promise<string | null> {
  const clientId = googleClientId();
  const libs = signInLibraries();
  if (!clientId || !libs) return "Google sign-in isn't available in this version of Aidha.";

  try {
    const Crypto = require("expo-crypto") as typeof import("expo-crypto");
    // Google gets the hash and puts it in the token; Supabase gets the original,
    // so a token made for another sign-in can't be replayed here.
    const nonce = Crypto.randomUUID();
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);

    libs.browser.maybeCompleteAuthSession();
    const redirectUri = googleRedirectUri(clientId);
    const request = new libs.auth.AuthRequest({
      clientId,
      redirectUri,
      scopes: ["openid", "email", "profile"],
      usePKCE: true,
      prompt: libs.auth.Prompt.SelectAccount,
      extraParams: { nonce: hashedNonce },
    });
    const result = await request.promptAsync(DISCOVERY);
    if (result.type === "cancel" || result.type === "dismiss") return null;
    if (result.type !== "success" || !result.params.code || !request.codeVerifier) return FAILED;

    const tokens = await libs.auth.exchangeCodeAsync(
      { clientId, code: result.params.code, redirectUri, extraParams: { code_verifier: request.codeVerifier } },
      DISCOVERY
    );
    if (!tokens.idToken) return FAILED;

    const { error } = await supabase.auth.signInWithIdToken({
      provider: "google",
      token: tokens.idToken,
      access_token: tokens.accessToken,
      nonce,
    });
    return error ? error.message : null;
  } catch (err) {
    console.error("googleSignIn: failed", err);
    return FAILED;
  }
}
