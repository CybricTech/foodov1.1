/**
 * Merchant login — branded email/password form ("Welcome back" /
 * "Sign in to manage your restaurant"). On success the auth
 * context resolves the merchant profile; a successful sign-in flips `profile`,
 * and the effect below sends the user to "/" so index.tsx performs the single,
 * role-based redirect (owner → dashboard, staff → frontline). PostHog
 * `merchant_login` is captured inside `signIn` (auth context).
 */
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";

import { useAuth } from "../src/lib/auth";
import { FORGOT_PASSWORD_URL, MARKETING_URL, PRIVACY_URL, TERMS_URL, openLink } from "../src/lib/links";
import { useTheme, type AppTheme } from "../src/theme";

export default function LoginScreen() {
  const theme = useTheme();
  const legalLinkStyle = legalLinkStyleFor(theme);
  const inputStyle = inputStyleFor(theme);
  const { signIn, profile } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
        <View style={{ alignItems: "center", marginBottom: 32 }}>
          <Image
            source={require("../assets/logo.png")}
            style={{ width: 180, height: 62 }}
            resizeMode="contain"
            accessibilityLabel="Foodo"
          />
          <Text style={{ fontSize: 22, fontWeight: "800", color: theme.colors.ink[900], marginTop: 16 }}>
            Welcome back
          </Text>
          <Text style={{ fontSize: 14, color: theme.colors.ink[400], marginTop: 4 }}>
            Sign in to manage your restaurant
          </Text>
        </View>

        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: theme.colors.ink[100],
            padding: 20,
            gap: 16,
          }}
        >
          <View>
            <Text style={{ fontSize: 13, fontWeight: "600", color: theme.colors.ink[500], marginBottom: 6 }}>
              Email
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="email"
              returnKeyType="next"
              keyboardAppearance={theme.keyboard}
              placeholder="you@restaurant.com"
              placeholderTextColor={theme.colors.ink[400]}
              style={inputStyle}
            />
          </View>

          <View>
            <Text style={{ fontSize: 13, fontWeight: "600", color: theme.colors.ink[500], marginBottom: 6 }}>
              Password
            </Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              textContentType="password"
              autoComplete="current-password"
              returnKeyType="go"
              keyboardAppearance={theme.keyboard}
              placeholder="••••••••"
              placeholderTextColor={theme.colors.ink[400]}
              style={inputStyle}
              onSubmitEditing={handleLogin}
            />
          </View>

          {!!error && (
            <View
              style={{
                backgroundColor: theme.colors.pepper[100],
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ fontSize: 13, color: theme.colors.pepper[700] }}>{error}</Text>
            </View>
          )}

          <Pressable
            onPress={handleLogin}
            disabled={loading}
            style={({ pressed }) => ({
              backgroundColor: theme.colors.brand,
              opacity: loading ? 0.6 : pressed ? 0.85 : 1,
              paddingVertical: 14,
              borderRadius: 12,
              alignItems: "center",
            })}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontSize: 15, fontWeight: "700" }}>Sign in</Text>
            )}
          </Pressable>

          <Pressable
            onPress={() => openLink(FORGOT_PASSWORD_URL)}
            hitSlop={8}
            accessibilityRole="link"
            style={{ alignSelf: "center" }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: theme.colors.leaf[700] }}>
              Forgot password?
            </Text>
          </Pressable>
        </View>

        {/* No in-app sign-up: explain where logins come from. */}
        <Text
          style={{
            fontSize: 13,
            color: theme.colors.ink[400],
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
  paddingHorizontal: 16,
  paddingVertical: 12,
  fontSize: 15,
  color: theme.colors.ink[900],
} as const);
