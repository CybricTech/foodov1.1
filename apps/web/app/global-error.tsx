"use client";

/** Last resort: the root layout itself failed, so this brings its own page. */
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import "./globals.css";
import { MessagePage, messageBtn } from "./_components/message-page";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en-NG">
      <body>
        <MessagePage
          title="Something went wrong"
          text="It’s on our side. Try again in a moment."
          reference={error.digest}
        >
          <button type="button" onClick={() => window.location.reload()} className={messageBtn}>Try again</button>
        </MessagePage>
      </body>
    </html>
  );
}
