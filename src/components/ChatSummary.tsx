import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { localIsoNow } from "../lib/localDatetime";
import { fetchCheckinSettings, fetchLatestMorningMessage, previewMorningMessage } from "../lib/morningCheckin";
import { colors } from "../lib/theme";

interface Summary {
  body: string;
  // True for the one written this morning; false for one built just now.
  written: boolean;
}

// Today's summary as Aidha's first message in the chat. Shown by itself when
// the morning summary is on (or one was written today); otherwise a "What's my
// day?" button asks for it.
export default function ChatSummary({ reloadToken }: { reloadToken: number }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [asked, setAsked] = useState(false);
  const [offered, setOffered] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const loadId = useRef(0);

  const load = useCallback(async (requested: boolean) => {
    const id = ++loadId.current;
    const [settings, latest] = await Promise.all([fetchCheckinSettings(), fetchLatestMorningMessage()]);
    if (id !== loadId.current) return;
    if (latest && latest.local_date === localIsoNow().slice(0, 10)) {
      setSummary({ body: latest.body, written: true });
      setIsLoading(false);
      return;
    }
    if (!settings?.enabled && !requested) {
      setSummary(null);
      setOffered(true);
      return;
    }
    const preview = await previewMorningMessage();
    if (id !== loadId.current) return;
    setSummary(preview ? { body: preview, written: false } : null);
    setOffered(!preview);
    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(asked);
    }, [load, asked])
  );

  // After the chat changes something, a freshly built summary is rebuilt.
  useEffect(() => {
    if (reloadToken > 0) load(asked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadToken]);

  if (summary) {
    return (
      <View>
        <View style={styles.bubble}>
          <Text style={styles.text}>{summary.body}</Text>
        </View>
        <Text style={styles.hint}>
          {summary.written ? "This morning's summary. " : ""}Reply to act on it - "I cleaned my room", "move dinner to 8".
        </Text>
      </View>
    );
  }

  if (!offered) return null;
  return (
    <Pressable
      onPress={() => {
        setIsLoading(true);
        setAsked(true);
        if (asked) load(true);
      }}
      style={styles.offer}
      accessibilityRole="button"
    >
      {isLoading ? (
        <ActivityIndicator size="small" color={colors.accent} />
      ) : (
        <Text style={styles.offerText}>☀️ What's my day?</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bubble: {
    alignSelf: "flex-start",
    maxWidth: "92%",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 6,
  },
  text: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.textPrimary,
  },
  hint: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 12,
    marginLeft: 4,
  },
  offer: {
    alignSelf: "flex-start",
    backgroundColor: colors.accentSoft,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginBottom: 12,
    minWidth: 130,
    alignItems: "center",
  },
  offerText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "600",
  },
});
