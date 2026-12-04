import { Pressable, Text, View } from "react-native";
import { Monitor, Moon, Palette, Sun, type LucideIcon } from "lucide-react-native";
import { useTheme, useAppearancePreference, type AppearancePreference } from "../../theme";
import { Section } from "./ui";

const OPTIONS: { value: AppearancePreference; label: string; icon: LucideIcon }[] = [
  { value: "system", label: "Auto", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

/** Auto / Light / Dark. Saved on this device; Auto follows the phone. */
export function AppearanceSection() {
  const theme = useTheme();
  const [pref, setPref] = useAppearancePreference();

  return (
    <Section
      title="Appearance"
      subtitle="Dark mode is easier on the eyes during late service. Auto follows your phone."
      icon={<Palette size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
    >
      <View
        accessibilityRole="radiogroup"
        style={{
          flexDirection: "row",
          padding: 3,
          gap: 3,
          borderRadius: 14,
          backgroundColor: theme.colors.ink[50],
          borderWidth: 1,
          borderColor: theme.colors.ink[100],
        }}
      >
        {OPTIONS.map(({ value, label, icon: Icon }) => {
          const active = pref === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={value === "system" ? "Match phone" : label}
              onPress={() => {
                if (!active) setPref(value);
              }}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 44,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                borderRadius: 11,
                backgroundColor: active ? theme.colors.surface : "transparent",
                opacity: pressed && !active ? 0.7 : 1,
                ...(active && !theme.isDark
                  ? {
                      shadowColor: "#12271F",
                      shadowOpacity: 0.08,
                      shadowRadius: 4,
                      shadowOffset: { width: 0, height: 1 },
                      elevation: 1,
                    }
                  : null),
                ...(active && theme.isDark ? { borderWidth: 1, borderColor: theme.colors.ink[200] } : null),
              })}
            >
              <Icon size={16} color={active ? theme.colors.ink[900] : theme.colors.ink[500]} strokeWidth={2} />
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "600",
                  color: active ? theme.colors.ink[900] : theme.colors.ink[500],
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Section>
  );
}
