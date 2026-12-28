"use client";

/**
 * Root error boundary. Catches crashes in segments without their own
 * error.tsx (landing page, segment layouts) and offers a retry instead
 * of the bare Next.js error screen.
 */
import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { MessagePage, messageBtn } from "./_components/message-page";

export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { boundary: "root" } });
  }, [error]);

  return (
    <MessagePage
      title="Something went wrong"
      text="It’s on our side. Try again in a moment."
      reference={error.digest}
    >
      <button type="button" onClick={reset} className={messageBtn}>Try again</button>
    </MessagePage>
  );
}
