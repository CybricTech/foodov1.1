"use client";

import { useSyncExternalStore } from "react";
import { classifyHost } from "@/lib/site";
import { notFoundCopy } from "@/lib/not-found";
import { MessagePage, messageBtn } from "./message-page";

const subscribe = () => () => {};

/**
 * Reads the address in the browser, not from the request: looking at the Host
 * header on the server would stop every storefront page being cached.
 */
export function NotFoundMessage() {
  const at = useSyncExternalStore(subscribe, () => `${window.location.host} ${window.location.pathname}`, () => " /");
  const [host, path] = at.split(" ");
  const { title, text, action } = notFoundCopy(host, path);
  return (
    <MessagePage title={title} text={text} logo={classifyHost(host).role !== "storefront"}>
      <a href={action.href} className={messageBtn}>{action.label}</a>
    </MessagePage>
  );
}
