"use client";

import { MessagePage, messageBtn } from "@/app/_components/message-page";

export default function OfflinePage() {
  return (
    <MessagePage title="You’re offline" text="Check your data or Wi-Fi, then try again.">
      <button type="button" onClick={() => window.location.reload()} className={messageBtn}>Try again</button>
    </MessagePage>
  );
}
