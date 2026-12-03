import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { ChangeLine } from "../lib/chatChanges";
import { colors } from "../lib/theme";

const ICONS: Record<ChangeLine["action"], keyof typeof Ionicons.glyphMap> = {
  complete: "checkmark-circle-outline",
  check_in: "repeat",
  reschedule: "calendar-outline",
};

// Changes Aidha proposes from the chat, waiting for the user's yes.
export default function ChangesCard({
  lines,
  busy,
  onConfirm,
  onCancel,
}: {
  lines: ChangeLine[];
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <View style={styles.card}>
      {lines.map((line, i) => (
        <View key={i} style={[styles.row, i > 0 && styles.rowBorder]}>
          <Ionicons name={ICONS[line.action]} size={20} color={colors.success} />
          <View style={styles.flex}>
            <Text style={styles.label}>{line.label}</Text>
            <Text style={styles.title}>{line.title}</Text>
            {line.detail && <Text style={styles.detail}>{line.detail}</Text>}
          </View>
        </View>
      ))}
      <View style={styles.actions}>
        <Pressable onPress={onCancel} disabled={busy} hitSlop={8} accessibilityRole="button">
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={onConfirm}
          disabled={busy}
          style={[styles.confirm, busy && styles.disabled]}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator size="small" color={colors.onSurfaceInverse} />
          ) : (
            <Text style={styles.confirmText}>Confirm</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: "stretch",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingBottom: 12,
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 12,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  flex: {
    flex: 1,
  },
  label: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  title: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
    marginTop: 1,
  },
  detail: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 18,
    paddingTop: 4,
  },
  cancel: {
    color: colors.textSecondary,
    fontSize: 14,
  },
  confirm: {
    backgroundColor: colors.accent,
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingVertical: 9,
    minWidth: 100,
    alignItems: "center",
  },
  confirmText: {
    color: colors.onSurfaceInverse,
    fontSize: 15,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.5,
  },
});
