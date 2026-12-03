import { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { colors } from "../lib/theme";

export interface SwipePage {
  key: string;
  label: string;
  // A small dot on the tab: there's something on that page.
  marked?: boolean;
  content: React.ReactNode;
}

// Full-height pages side by side, with tabs on top: swipe between them or tap a
// tab. Leaving a page closes the keyboard, so whatever was being typed saves
// the same way it does when tapping elsewhere.
export default function SwipePages({ pages, swipeEnabled = true }: { pages: SwipePage[]; swipeEnabled?: boolean }) {
  // Each page is given the pager's exact size, so its own scrolling and any
  // bar docked at its bottom stay on screen.
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const [index, setIndex] = useState(0);
  const scroll = useRef<ScrollView>(null);

  function show(next: number) {
    Keyboard.dismiss();
    setIndex(next);
    scroll.current?.scrollTo({ x: next * width, animated: true });
  }

  // The pager shrinks when the keyboard opens; keep the same page in view.
  useEffect(() => {
    scroll.current?.scrollTo({ x: index * width, animated: false });
    // Only when the width changes - not on every page change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  function handleScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (width === 0) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== index && next >= 0 && next < pages.length) setIndex(next);
  }

  return (
    <View style={styles.flex}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {pages.map((page, i) => (
          <Pressable
            key={page.key}
            onPress={() => show(i)}
            style={[styles.tab, i === index && styles.tabActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: i === index }}
            accessibilityLabel={page.marked ? `${page.label}, has content` : page.label}
          >
            <Text style={[styles.tabText, i === index && styles.tabTextActive]}>{page.label}</Text>
            {page.marked && <View style={styles.mark} />}
          </Pressable>
        ))}
      </View>

      <View style={styles.pager} onLayout={(e) => setSize(e.nativeEvent.layout)}>
        {width > 0 && (
          <ScrollView
            ref={scroll}
            horizontal
            pagingEnabled
            scrollEnabled={swipeEnabled}
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onScroll={handleScroll}
            scrollEventThrottle={16}
            onScrollBeginDrag={() => Keyboard.dismiss()}
          >
            {pages.map((page) => (
              <View key={page.key} style={{ width, height }}>
                {page.content}
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  pager: {
    flex: 1,
    overflow: "hidden",
  },
  tabs: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginTop: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabActive: {
    borderBottomColor: colors.accent,
  },
  tabText: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.accent,
  },
  mark: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
});
