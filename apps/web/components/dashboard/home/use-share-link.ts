"use client";

import { useState } from "react";

export interface ShareLink {
  host: string;
  url: string;
  /** The restaurant's name, for the message. */
  name: string;
}

export function useShareLink({ url, name }: ShareLink) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked: the link is on screen to copy by hand.
    }
  }

  async function share() {
    const text = `Order from ${name} here: ${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: name, text, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // they closed it
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  return { copied, copy, share };
}
