import { MessagePage } from "@/app/_components/message-page";

/** Opened by riders, so it points to the person who sent it, not to us. */
export default function DeliveryNotFound() {
  return <MessagePage title="This delivery link doesn’t work" text="Ask the restaurant to send you the link again." />;
}
