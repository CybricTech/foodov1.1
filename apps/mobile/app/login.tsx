/**
 * Merchant login — the same form and wording as the web sign-in. On success the auth
 * context resolves the merchant profile; a successful sign-in flips `profile`,
 * and the effect below sends the user to "/" so index.tsx performs the single,
 * role-based redirect (owner → dashboard, staff → frontline). PostHog
 * `merchant_login` is captured inside `signIn` (auth context).
 */
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { Eye, EyeOff } from "lucide-react-native";

import { FoodoLogo } from "../src/components/foodo-logo";
import { useAuth } from "../src/lib/auth";
import { FORGOT_PASSWORD_URL, MARKETING_URL, PRIVACY_URL, TERMS_URL, openLink } from "../src/lib/links";
import { useTheme, type AppTheme } from "../src/theme";

export default function LoginScreen() {
  const theme = useTheme();
  const legalLinkStyle = legalLinkStyleFor(theme);
  const inputStyle = inputStyleFor(theme);
  const labelStyle = labelStyleFor(theme);
  const { signIn, profile } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const passwordRef = useRef<TextInput>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Once authenticated, hand off to "/" which routes by role (owner → owner
  // dashboard, staff → frontline). Keeping that decision in one place (index.tsx)
  // avoids the role-routing drifting between here and the entry redirect.
  useEffect(() => {
    if (profile) router.replace("/");
  }, [profile]);

  async function handleLogin() {
    if (loading) return;
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setLoading(true);
    setError("");
    const { error: signInError } = await signIn(email, password);
    if (signInError) {
      setError(signInError);
      setLoading(false);
      return;
    }
    // Navigation happens via the effect when `profile` lands.
    setLoading(false);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.colors.canvas }}
      behavior="padding"
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Capped so the form doesn't stretch across a tablet. */}
        <View style={{ width: "100%", maxWidth: 400, alignSelf: "center" }}>
          <View style={{ alignItems: "center", marginBottom: 28 }}>
            <FoodoLogo height={34} />
          </View>

          <View
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: theme.colors.ink[200],
              padding: 20,
              gap: 16,
            }}
          >
            <View>
              <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: "800", color: theme.colors.ink[900] }}>
                Sign in
              </Text>
              <Text style={{ fontSize: 15, lineHeight: 22, color: theme.colors.ink[500], marginTop: 4 }}>
                Your orders, menu and money, in one place.
              </Text>
            </View>

            <View>
              <Text style={labelStyle}>Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                accessibilityLabel="Email"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="username"
                autoComplete="email"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordRef.current?.focus()}
                keyboardAppearance={theme.keyboard}
                placeholder="you@restaurant.com"
                placeholderTextColor={theme.colors.ink[400]}
                style={inputStyle}
              />
            </View>

            <View>
              <Text style={labelStyle}>Password</Text>
              <View>
                <TextInput
                  ref={passwordRef}
                  value={password}
                  onChangeText={setPassword}
                  accessibilityLabel="Password"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="password"
                  autoComplete="current-password"
                  returnKeyType="go"
                  keyboardAppearance={theme.keyboard}
                  style={[inputStyle, { paddingRight: 52 }]}
                  onSubmitEditing={handleLogin}
                />
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                  style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 48, alignItems: "center", justifyContent: "center" }}
                >
                  {showPassword ? (
                    <EyeOff size={20} color={theme.colors.ink[500]} />
                  ) : (
                    <Eye size={20} color={theme.colors.ink[500]} />
                  )}
                </Pressable>
              </View>
            </View>

            {!!error && (
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={{
                  backgroundColor: theme.colors.pepper[100],
                  borderRadius: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                }}
              >
                <Text style={{ fontSize: 14, lineHeight: 20, color: theme.colors.pepper[700] }}>{error}</Text>
              </View>
            )}

            <Pressable
              onPress={handleLogin}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Sign in"
              accessibilityState={{ busy: loading, disabled: loading }}
              style={({ pressed }) => ({
                backgroundColor: theme.colors.brand,
                opacity: loading ? 0.6 : pressed ? 0.85 : 1,
                minHeight: 50,
                borderRadius: 999,
                alignItems: "center",
                justifyContent: "center",
              })}
            >
              {loading ? (
                <ActivityIndicator color={theme.colors.onBrand} />
              ) : (
                <Text style={{ color: theme.colors.onBrand, fontSize: 16, fontWeight: "600" }}>Sign in</Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => openLink(FORGOT_PASSWORD_URL)}
              hitSlop={12}
              accessibilityRole="link"
              style={{ alignSelf: "center" }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.leaf[700] }}>
                Forgot password?
              </Text>
            </Pressable>
          </View>

          {/* No in-app sign-up: explain where logins come from. */}
          <Text
            style={{
              fontSize: 13,
              color: theme.colors.ink[500],
              textAlign: "center",
              marginTop: 20,
              lineHeight: 19,
            }}
          >
            Foodo Merchant is for restaurants on Foodo. Your login is created when your
            restaurant joins, and staff logins are added by the restaurant owner.{" "}
            <Text
              onPress={() => openLink(MARKETING_URL)}
              accessibilityRole="link"
              style={{ color: theme.colors.leaf[700], fontWeight: "600" }}
            >
              Learn more at foodo.ng
            </Text>
          </Text>

          <View style={{ flexDirection: "row", justifyContent: "center", gap: 20, marginTop: 16 }}>
            <Text onPress={() => openLink(PRIVACY_URL)} accessibilityRole="link" style={legalLinkStyle}>
              Privacy Policy
            </Text>
            <Text onPress={() => openLink(TERMS_URL)} accessibilityRole="link" style={legalLinkStyle}>
              Terms of Service
            </Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const legalLinkStyleFor = (theme: AppTheme) => ({
  fontSize: 12,
  fontWeight: "600",
  color: theme.colors.ink[500],
  textDecorationLine: "underline",
} as const);

const inputStyleFor = (theme: AppTheme) => ({
  borderWidth: 1,
  borderColor: theme.colors.ink[200],
  borderRadius: 12,
  paddingHorizontal: 14,
  minHeight: 48,
  fontSize: 16,
  color: theme.colors.ink[900],
} as const);

const labelStyleFor = (theme: AppTheme) => ({
  fontSize: 14,
  fontWeight: "500",
  color: theme.colors.ink[700],
  marginBottom: 6,
} as const);
