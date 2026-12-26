/**
 * Dispatch modal — RN port of the web frontline dispatch flow.
 *
 * Two steps mirroring web: (1) choose Platform Rider vs In-House Rider, then
 * (2) confirm. On confirm it first marks the order ready_for_pickup, then calls
 * the dispatch API (both via Bearer-authed routes). The parent owns the actual
 * API calls + optimistic state; this component is presentational + step state.
 */
import { Pressable, Text, View } from "react-native";

import { Sheet } from "../../components/sheet";
import { useTheme } from "../../theme";
import type { OrderRow } from "./types";

export interface DispatchState {
  order: OrderRow;
  step: "select" | "confirm";
  selectedType: "platform_rider" | "own_rider" | null;
}

interface DispatchModalProps {
  state: DispatchState | null;
  loading: boolean;
  error: string | null;
  onChange: (next: DispatchState) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export function DispatchModal({
  state,
  loading,
  error,
  onChange,
  onConfirm,
  onClose,
}: DispatchModalProps) {
  const theme = useTheme();
  return (
    <Sheet visible={!!state} onClose={onClose} style={{ paddingBottom: 20 }}>
        {state && (
          <>
            {state.step === "select" ? (
              <>
                <Header
                  title="Who’s delivering?"
                  subtitle={`Order #${state.order.order_number}`}
                  onClose={onClose}
                />
                <View
                  style={{
                    flexDirection: "row",
                    gap: 12,
                    paddingHorizontal: 20,
                    paddingBottom: 8,
                  }}
                >
                  <Choice
                    title="Foodo rider"
                    subtitle="We find one for you"
                    accent={theme.colors.leaf[700]}
                    accentSoft={theme.colors.leaf[50]}
                    onPress={() =>
                      onChange({ ...state, selectedType: "platform_rider", step: "confirm" })
                    }
                  />
                  <Choice
                    title="My rider"
                    subtitle="Someone on your team"
                    accent={theme.colors.ink[900]}
                    accentSoft={theme.colors.ink[50]}
                    onPress={() =>
                      onChange({ ...state, selectedType: "own_rider", step: "confirm" })
                    }
                  />
                </View>
              </>
            ) : (
              <>
                <Header
                  title="Send it out?"
                  subtitle={`Order #${state.order.order_number}`}
                />
                <View style={{ paddingHorizontal: 20 }}>
                  <View
                    style={{
                      borderRadius: 12,
                      padding: 16,
                      backgroundColor:
                        state.selectedType === "platform_rider"
                          ? theme.colors.leaf[50]
                          : theme.colors.ink[50],
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: "800",
                        color:
                          state.selectedType === "platform_rider"
                            ? theme.colors.leaf[700]
                            : theme.colors.ink[900],
                      }}
                    >
                      {state.selectedType === "platform_rider"
                        ? "Foodo rider"
                        : "My rider"}
                    </Text>
                    <Text style={{ fontSize: 13, color: theme.colors.ink[500], marginTop: 3 }}>
                      {state.selectedType === "platform_rider"
                        ? "We’ll find a rider and send them to you"
                        : "Someone on your team takes it"}
                    </Text>
                  </View>
                  {!!error && (
                    <Text style={{ fontSize: 13, color: theme.colors.pepper[700], marginTop: 10 }}>
                      {error}
                    </Text>
                  )}
                  <View style={{ flexDirection: "row", gap: 12, marginTop: 16 }}>
                    <Pressable
                      onPress={() => onChange({ ...state, step: "select" })}
                      disabled={loading}
                      style={({ pressed }) => ({
                        flex: 1,
                        paddingVertical: 14,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: theme.colors.ink[200],
                        alignItems: "center",
                        opacity: loading ? 0.6 : pressed ? 0.8 : 1,
                      })}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}>
                        Back
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={onConfirm}
                      disabled={loading}
                      style={({ pressed }) => ({
                        flex: 1,
                        paddingVertical: 14,
                        borderRadius: 12,
                        alignItems: "center",
                        backgroundColor:
                          state.selectedType === "platform_rider"
                            ? theme.colors.brand
                            : theme.colors.inverse,
                        opacity: loading ? 0.6 : pressed ? 0.85 : 1,
                      })}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "800", color: state.selectedType === "platform_rider" ? theme.colors.onBrand : theme.colors.onInverse }}>
                        {loading ? "Sending…" : "Confirm"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </>
            )}
          </>
        )}
    </Sheet>
  );
}

function Header({
  title,
  subtitle,
  onClose,
}: {
  title: string;
  subtitle: string;
  onClose?: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-start",
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 14,
      }}
    >
      <View>
        <Text style={{ fontSize: 17, fontWeight: "800", color: theme.colors.ink[900] }}>
          {title}
        </Text>
        <Text style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 2 }}>
          {subtitle}
        </Text>
      </View>
      {onClose && (
        <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={{ fontSize: 20, color: theme.colors.ink[400] }}>✕</Text>
        </Pressable>
      )}
    </View>
  );
}

function Choice({
  title,
  subtitle,
  accent,
  accentSoft,
  onPress,
}: {
  title: string;
  subtitle: string;
  accent: string;
  accentSoft: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: "center",
        gap: 8,
        padding: 18,
        borderRadius: 14,
        borderWidth: 2,
        borderColor: accent,
        backgroundColor: accentSoft,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Text style={{ fontSize: 14, fontWeight: "800", color: accent }}>{title}</Text>
      <Text style={{ fontSize: 11, color: theme.colors.ink[500] }}>{subtitle}</Text>
    </Pressable>
  );
}
