/** Shown instead of an empty list when a screen's data didn't load. */
import { Pressable, Text, View } from "react-native";

import { useTheme } from "../theme";

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 6, backgroundColor: theme.colors.canvas }}>
      <Text style={{ fontSize: 18, fontWeight: "700", color: theme.colors.ink[900], textAlign: "center" }}>
        We couldn’t load {what}
      </Text>
      <Text style={{ fontSize: 14, color: theme.colors.ink[500], textAlign: "center" }}>
        Check your connection and try again.
      </Text>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        style={({ pressed }) => ({
          marginTop: 14,
          minHeight: 44,
          justifyContent: "center",
          paddingHorizontal: 22,
          borderRadius: 999,
          backgroundColor: theme.colors.brand,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ fontSize: 15, fontWeight: "600", color: theme.colors.onBrand }}>Try again</Text>
      </Pressable>
    </View>
  );
}
