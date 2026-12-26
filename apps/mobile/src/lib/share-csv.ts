/** Hand a spreadsheet to the share sheet (save to Files, WhatsApp, email…). */
import { Alert } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

export async function shareCsv(fileName: string, csv: string, title: string): Promise<void> {
  try {
    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert("Can’t share from this phone", "Open Foodo on the web to download it instead.");
      return;
    }
    const file = new File(Paths.cache, fileName);
    if (file.exists) file.delete();
    file.create();
    file.write(csv);
    await Sharing.shareAsync(file.uri, {
      mimeType: "text/csv",
      UTI: "public.comma-separated-values-text",
      dialogTitle: title,
    });
  } catch (e) {
    console.warn("[share-csv]", e);
    Alert.alert("We couldn’t make the spreadsheet", "Please try again.");
  }
}
