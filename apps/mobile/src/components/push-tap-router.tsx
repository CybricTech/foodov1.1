/**
 * Opens the orders queue when someone taps a new-order alert.
 *
 * Works from a cold start too: the tap is held until we know who is signed in,
 * then owners land on their Orders tab and staff on the kitchen queue.
 */
import { useEffect } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";

import { useAuth } from "../lib/auth";

function PushTapRouterNative() {
  const response = Notifications.useLastNotificationResponse();
  const { loading, profile } = useAuth();
  const role = profile?.role;

  useEffect(() => {
    if (!response || loading || !role) return;
    const data = response.notification.request.content.data as { orderId?: string } | undefined;
    if (!data?.orderId) return;
    // Let the entry redirect settle first, or it would replace this screen.
    const id = setTimeout(() => {
      router.navigate(role === "merchant_staff" ? "/(frontline)/orders" : "/(owner)/(tabs)/orders");
      Notifications.clearLastNotificationResponse();
    }, 250);
    return () => clearTimeout(id);
  }, [response, loading, role]);

  return null;
}

export const PushTapRouter = Platform.OS === "web" ? () => null : PushTapRouterNative;
