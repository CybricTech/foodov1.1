/**
 * Bottom sheet: the one modal shell for the app.
 *
 * Lifts above the keyboard (a sheet pinned to the bottom is otherwise hidden
 * behind it), keeps its buttons clear of the home indicator, and closes on a
 * tap outside or Android's back button.
 */
import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../theme";

export function Sheet({
  visible = true,
  onClose,
  onShow,
  style,
  children,
}: {
  visible?: boolean;
  onClose: () => void;
  onShow?: () => void;
  /** Merged over the sheet's own surface. */
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onShow={onShow}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable
          onPress={onClose}
          accessible={false}
          style={{
            flex: 1,
            justifyContent: "flex-end",
            alignItems: "center",
            paddingTop: insets.top + 12,
            backgroundColor: theme.isDark ? "rgba(0,0,0,0.65)" : "rgba(0,0,0,0.4)",
          }}
        >
          <Pressable
            onPress={() => {}}
            accessible={false}
            accessibilityViewIsModal
            style={[
              {
                width: "100%",
                // Tablets: a sheet, not a billboard.
                maxWidth: 640,
                flexShrink: 1,
                backgroundColor: theme.colors.elevated,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                overflow: "hidden",
              },
              style,
              { marginBottom: 0, paddingBottom: insets.bottom + paddingBottomOf(style) },
            ]}
          >
            {children}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function paddingBottomOf(style: StyleProp<ViewStyle>): number {
  const s = (Array.isArray(style) ? Object.assign({}, ...style) : style ?? {}) as ViewStyle;
  const v = s.paddingBottom ?? s.paddingVertical ?? s.padding;
  return typeof v === "number" ? v : 0;
}
