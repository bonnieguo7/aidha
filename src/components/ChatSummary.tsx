import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { localIsoNow } from "../lib/localDatetime";
import { fetchLatestMorningMessage, greetingFor, previewMorningMessage } from "../lib/morningCheckin";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

interface Summary {
  body: string;
  // True for the one written this morning; false for one built just now.
  written: boolean;
}

// Today's summary, pinned above the chat. Folded into one line, and scrolls
// within itself when open so the chat stays in view. Built only once it's opened.
export default function ChatSummary({
  reloadToken,
  startOpen = false,
}: {
  reloadToken: number;
  // Open already, for someone who tapped the morning summary's notification.
  startOpen?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [isOpen, setIsOpen] = useState(startOpen);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const loadId = useRef(0);
  const { height } = useWindowDimensions();

  const load = useCallback(async () => {
    const id = ++loadId.current;
    setIsLoading(true);
    const latest = await fetchLatestMorningMessage();
    const written = latest?.local_date === localIsoNow().slice(0, 10) ? latest.body : null;
    const now = new Date();
    // In the morning it opens however today's summary would.
    const later = now.getHours() >= 12;
    const body = written ?? (await previewMorningMessage(later ? greetingFor(now) : undefined, later));
    if (id !== loadId.current) return;
    setSummary(body ? { body, written: Boolean(written) } : null);
    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isOpen) load();
    }, [load, isOpen])
  );

  // After the chat changes something, an open summary is rebuilt.
  useEffect(() => {
    if (reloadToken > 0 && isOpen) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadToken]);

  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => setIsOpen((open) => !open)}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <Text style={styles.title}>☀️ What's my day?</Text>
        <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.textMuted} />
      </Pressable>
      {isOpen && (
        <ScrollView style={{ maxHeight: height * 0.35 }} contentContainerStyle={styles.body}>
          {summary ? (
            <>
              <Text style={styles.text} selectable>{summary.body}</Text>
              <Text style={styles.hint}>
                {summary.written ? "This morning's summary. " : ""}Reply to act on it - "I cleaned my room", "move
                dinner to 8".
              </Text>
            </>
          ) : isLoading ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Text style={styles.hint} onPress={load} accessibilityRole="button">
              Couldn't load your day. Tap to try again.
            </Text>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
  },
  header: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
  pressed: {
    opacity: 0.6,
  },
  title: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 10,
  },
  text: {
    fontSize: type.body,
    lineHeight: 21,
    color: colors.textPrimary,
  },
  hint: {
    fontSize: type.caption,
    color: colors.textSecondary,
  },
});
