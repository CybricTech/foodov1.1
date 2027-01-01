import { getBanks } from "@/lib/banks";
import { createPayout, getMasterBalanceKobo, getPayoutByReference, listBanks, nameEnquiry } from "@/lib/fossapay";
import { createServiceClient } from "@/lib/supabase/server";
import { escapeTelegramHtml, sendTelegramAlert } from "@/lib/telegram";
import type { WithdrawDeps } from "./withdraw-core";

/** The real FossaPay and the real database, for the routes. */
export function withdrawDeps(): WithdrawDeps {
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    service: createServiceClient() as any,
    fossa: { listBanks, nameEnquiry, getMasterBalanceKobo, createPayout, getPayoutByReference },
    paystackBanks: getBanks,
    alert: async (title, message) => {
      console.warn(`[withdraw] ${title}: ${message}`);
      await sendTelegramAlert(`<b>${escapeTelegramHtml(title)}</b>\n${escapeTelegramHtml(message)}`);
    },
  };
}
