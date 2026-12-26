import { Alert, Linking } from "react-native";

/** Open a WhatsApp chat with a ready-to-edit message. Nothing sends by itself. */
export async function openWhatsApp(number: string, text: string): Promise<void> {
  try {
    await Linking.openURL(`https://wa.me/${number}?text=${encodeURIComponent(text)}`);
  } catch {
    Alert.alert("WhatsApp didn’t open", "Check that it’s installed on this phone.");
  }
}
