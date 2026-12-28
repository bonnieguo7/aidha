import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../lib/AuthContext";
import { googleSignInAvailable, signInWithGoogle } from "../lib/googleSignIn";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import SkyScreen from "../components/SkyScreen";
import { useSky } from "../lib/SkyContext";
import { skyChip } from "../lib/sky";

export default function AuthScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { signIn, signUp } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"sign_in" | "sign_up">("sign_in");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { sky } = useSky();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isWithGoogle, setIsWithGoogle] = useState(false);
  const offersGoogle = googleSignInAvailable();
  const busy = isSubmitting || isWithGoogle;

  // Creates the account the first time, and signs in after that.
  async function handleGoogle() {
    setError(null);
    setNotice(null);
    setIsWithGoogle(true);
    setError(await signInWithGoogle());
    setIsWithGoogle(false);
  }

  async function handleSubmit() {
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    if (mode === "sign_in") {
      setError(await signIn(email.trim(), password));
    } else {
      const result = await signUp(email.trim(), password);
      setError(result.error);
      if (result.needsConfirmation) {
        setNotice(`Almost there. Open the link we sent to ${email.trim()}, then sign in.`);
        setMode("sign_in");
      }
    }
    setIsSubmitting(false);
  }

  const canSubmit = Boolean(email.trim() && password) && !busy;

  return (
    <SkyScreen>
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Image source={require("../../assets/icon.png")} style={styles.logo} accessibilityIgnoresInvertColors />
      <Text style={[styles.title, { color: sky.ink }]}>Aidha</Text>
      <Text style={[styles.tagline, { color: sky.muted }]}>
        Say what you need to do. Aidha remembers it, and tells you when to leave.
      </Text>

      {notice && (
        <Text style={styles.notice} accessibilityLiveRegion="polite">
          {notice}
        </Text>
      )}

      {offersGoogle && (
        <>
          <Pressable
            style={[styles.googleButton, busy && styles.buttonDisabled]}
            onPress={handleGoogle}
            disabled={busy}
            accessibilityRole="button"
          >
            {isWithGoogle ? (
              <ActivityIndicator color={colors.textPrimary} />
            ) : (
              <>
                <Ionicons name="logo-google" size={18} color={colors.textPrimary} />
                <Text style={styles.googleButtonText}>Continue with Google</Text>
              </>
            )}
          </Pressable>
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={[styles.dividerText, { color: sky.muted }]}>or use email</Text>
            <View style={styles.dividerLine} />
          </View>
        </>
      )}

      <Text style={[styles.label, { color: sky.ink }]}>Email</Text>
      <TextInput
        style={styles.input}
        accessibilityLabel="Email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Text style={[styles.label, { color: sky.ink }]}>Password</Text>
      <TextInput
        style={styles.input}
        accessibilityLabel="Password"
        secureTextEntry
        autoComplete={mode === "sign_in" ? "current-password" : "new-password"}
        textContentType={mode === "sign_in" ? "password" : "newPassword"}
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={() => canSubmit && handleSubmit()}
      />

      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable
        style={[styles.button, !canSubmit && styles.buttonDisabled]}
        onPress={handleSubmit}
        disabled={!canSubmit}
        accessibilityRole="button"
      >
        {isSubmitting ? (
          <ActivityIndicator color={colors.onSurfaceInverse} />
        ) : (
          <Text style={styles.buttonText}>
            {mode === "sign_in" ? "Sign in" : "Create account"}
          </Text>
        )}
      </Pressable>

      <Pressable
        onPress={() => {
          setError(null);
          setNotice(null);
          setMode(mode === "sign_in" ? "sign_up" : "sign_in");
        }}
        hitSlop={8}
        accessibilityRole="button"
      >
        <Text style={[styles.switchText, { color: sky.ink }]}>
          {mode === "sign_in"
            ? "New here? Create an account"
            : "Already have an account? Sign in"}
        </Text>
      </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
    </SkyScreen>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  logo: {
    width: 76,
    height: 76,
    borderRadius: radius.medium,
    alignSelf: "center",
    marginBottom: 12,
  },
  title: {
    fontSize: type.heading,
    fontWeight: "700",
    textAlign: "center",
    color: colors.textPrimary,
  },
  tagline: {
    fontSize: type.body,
    lineHeight: 21,
    textAlign: "center",
    color: colors.textSecondary,
    marginTop: 6,
    marginBottom: 28,
  },
  notice: {
    fontSize: type.body,
    lineHeight: 21,
    color: colors.textPrimary,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.medium,
    overflow: "hidden",
    padding: 14,
    marginBottom: 16,
  },
  googleButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 50,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  googleButtonText: {
    fontSize: type.large,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  divider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    fontSize: type.caption,
    color: colors.textSecondary,
  },
  label: {
    fontSize: type.caption,
    fontWeight: "600",
    color: colors.textSecondary,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    padding: 12,
    marginBottom: 12,
    fontSize: type.large,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
  },
  error: {
    ...skyChip(colors),
    color: colors.danger,
    marginBottom: 12,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    padding: 14,
    alignItems: "center",
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: colors.onSurfaceInverse,
    fontSize: type.large,
    fontWeight: "600",
  },
  switchText: {
    fontWeight: "600",
    textDecorationLine: "underline",
    textAlign: "center",
    marginTop: 16,
  },
});
