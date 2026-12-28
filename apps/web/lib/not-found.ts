import { classifyHost } from "@/lib/site";

export type MessageAction = { label: string; href: string };
export type NotFoundCopy = { title: string; text: string; action: MessageAction };

const LOST = "We can’t find that page";
const CHECK = "The link may be old, or typed slightly wrong.";

/**
 * What a dead link says, by where it was opened. One page serves every host: a
 * restaurant's own address, foodo.ng, the dashboard and the admin.
 */
export function notFoundCopy(host: string, path: string): NotFoundCopy {
  const where = classifyHost(host);
  if (where.role === "storefront") {
    const atFrontDoor = path === "/" || path.replace(/\/$/, "") === `/${where.slug}`;
    return atFrontDoor
      ? {
          title: "We can’t find this restaurant",
          text: "Check the web address, or ask the restaurant to send you their link again.",
          action: { label: "Go to foodo.ng", href: "https://foodo.ng" },
        }
      : { title: LOST, text: CHECK, action: { label: "See the menu", href: "/" } };
  }
  if (where.role === "admin" || /^\/admin(\/|$)/.test(path)) {
    return { title: LOST, text: CHECK, action: { label: "Back to admin", href: "/admin" } };
  }
  if (where.role === "dashboard" || /^\/dashboard(\/|$)/.test(path)) {
    return { title: LOST, text: CHECK, action: { label: "Go to your dashboard", href: "/dashboard" } };
  }
  return {
    title: LOST,
    text: "Check the web address. If you’re looking for a restaurant, ask them to send you their link again.",
    action: { label: "Go to the home page", href: "/" },
  };
}
