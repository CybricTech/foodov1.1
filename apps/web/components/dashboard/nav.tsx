"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createBrowserClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { cn, Logo } from "@foodo/ui";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import {
  Home,
  ClipboardList,
  UtensilsCrossed,
  Users,
  BarChart3,
  Settings,
  Wallet,
  Megaphone,
  LogOut,
  type LucideIcon,
} from "lucide-react";

interface DashboardNavProps {
  restaurantId: string;
  userName: string;
  role: "merchant_owner" | "merchant_staff";
}

const NAV_ITEMS: { href: string; label: string; icon: LucideIcon; exact: boolean }[] = [
  { href: "/dashboard",           label: "Home",       icon: Home,            exact: true  },
  { href: "/dashboard/orders",    label: "Orders",     icon: ClipboardList,   exact: false },
  { href: "/dashboard/menu",      label: "Menu",       icon: UtensilsCrossed, exact: false },
  { href: "/dashboard/customers", label: "Customers",  icon: Users,           exact: false },
  { href: "/dashboard/marketing", label: "Marketing",  icon: Megaphone,       exact: false },
  { href: "/dashboard/analytics", label: "Analytics",  icon: BarChart3,       exact: false },
  { href: "/dashboard/wallet",    label: "Wallet",     icon: Wallet,          exact: false },
  { href: "/dashboard/settings",  label: "Settings",   icon: Settings,        exact: false },
];

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((n) => n[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

/**
 * The Saffron ping (brand book, logo): the mark of "this one". Here it marks
 * the page you're on, the same dot that follows the wordmark.
 */
function Ping({ className }: { className?: string }) {
  return <span aria-hidden className={cn("size-1.5 rounded-full bg-accent", className)} />;
}

/**
 * Merchant navigation. Desktop: a Leaf sidebar with the reversed wordmark, the
 * brand's own ground (Leaf carries the brand; Cream is the page). Mobile: a
 * light tab bar, the active tab marked by the ping.
 */
export function DashboardNav({ restaurantId: _restaurantId, userName, role: _role }: DashboardNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createBrowserClient();

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/dashboard/login");
  }

  const isActive = (item: (typeof NAV_ITEMS)[number]) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  return (
    <>
      {/* ── Desktop sidebar ─────────────────────────────────────────────── */}
      <nav
        aria-label="Main"
        className="hidden md:flex flex-col fixed left-0 top-0 bottom-0 w-60 z-30 bg-chrome text-white dark:border-r dark:border-white/[0.06]"
      >
        {/* A soft light from the top, so the Leaf reads as a surface, not a flat fill. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(120%_100%_at_0%_0%,rgb(255_255_255/0.09),transparent_70%)]"
        />

        <div className="relative px-6 pt-7 pb-6">
          <Link href="/dashboard" aria-label="Foodo home" className="inline-flex rounded-md focus-visible:outline-white">
            <Logo tone="reversed" className="h-[26px]" />
          </Link>
        </div>

        <div className="relative flex-1 overflow-y-auto px-3 pb-3">
          <ul className="space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex h-10 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors duration-150 ease-out",
                      active
                        ? "bg-white/[0.12] font-semibold text-white"
                        : "font-medium text-white/70 hover:bg-white/[0.06] hover:text-white",
                    )}
                  >
                    <Icon size={18} strokeWidth={active ? 2.25 : 2} className="flex-shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    {active && <Ping />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Account */}
        <div className="relative space-y-3 border-t border-white/10 px-3 pt-4 pb-5">
          <ThemeToggle compact onChrome className="mx-1" />
          <div className="flex items-center gap-3 px-2">
            <span className="flex size-8 flex-shrink-0 items-center justify-center rounded-full bg-accent font-display text-[13px] font-extrabold text-on-accent">
              {getInitials(userName)}
            </span>
            <p className="min-w-0 flex-1 truncate text-sm font-medium text-white/90">{userName}</p>
            <button
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="flex size-8 flex-shrink-0 items-center justify-center rounded-lg text-white/60 transition-colors duration-150 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <LogOut size={16} strokeWidth={2} />
            </button>
          </div>
        </div>
      </nav>

      {/* ── Mobile tab bar — everything except Settings ─────────────────── */}
      <nav
        aria-label="Main"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 flex border-t border-ink-100 bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
      >
        {NAV_ITEMS.filter((item) => item.href !== "/dashboard/settings").map((item) => {
          const active = isActive(item);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex flex-1 flex-col items-center justify-center gap-1 pt-2.5 pb-2 transition-colors duration-150",
                active ? "text-leaf-700" : "text-ink-400",
              )}
            >
              <Icon size={20} strokeWidth={active ? 2.25 : 1.75} />
              <span className="text-[10px] font-semibold">{item.label}</span>
              {active && <Ping className="absolute top-1" />}
            </Link>
          );
        })}
      </nav>

      {/* ── Settings — home page only, mobile only ──────────────────────── */}
      {pathname === "/dashboard" && (
        <Link
          href="/dashboard/settings"
          className="md:hidden fixed bottom-[76px] right-4 z-40 flex size-11 items-center justify-center rounded-full border border-ink-100 bg-surface shadow-overlay transition-transform active:scale-95"
          aria-label="Settings"
        >
          <Settings size={20} strokeWidth={1.75} className="text-ink-600" />
        </Link>
      )}
    </>
  );
}
