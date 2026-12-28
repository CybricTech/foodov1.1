"use client";

/**
 * Storefront error boundary. Catches server-component crashes for
 * /[restaurant_slug] and below (e.g. a transient Supabase 525 on the
 * restaurant lookup) and shows a retryable, customer-friendly screen
 * instead of a dead page.
 */
import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { MessagePage, messageBtn } from "@/app/_components/message-page";
import { cn } from "@foodo/ui";

export default function StorefrontError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { boundary: "storefront" } });
  }, [error]);

  return (
    <MessagePage
      logo={false}
      title="This page didn’t load"
      text="It’s usually over in a moment. Try again."
      reference={error.digest}
    >
      <button type="button" onClick={reset} className={cn(messageBtn, "!bg-primary !text-white hover:opacity-90")}>Try again</button>
    </MessagePage>
  );
}
