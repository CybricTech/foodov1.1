"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Banknote, Bell, Check, ChevronLeft, ChevronRight, CircleUser, Clock, Bike, Store, Users, type LucideIcon } from "lucide-react";
import { cn } from "@foodo/ui";
import type { RiderContactStatus } from "@foodo/utils";
import { createBrowserClient } from "@/lib/supabase/client";
import {
  changedFields, FIELD_SECTION, fieldProblem, formFromRow, SECTIONS, sectionSummaries, writesFor,
  type FeeDefaults, type Field, type SectionKey, type SettingsForm, type SettingsRow, type Write,
} from "@/lib/settings-form";
import { StoreSwitch } from "../home/store-switch";
import { AccountSection, type Agreement } from "./account-section";
import { AlertsSection } from "./alerts-section";
import { DeliverySection } from "./delivery-section";
import { HoursSection } from "./hours-section";
import { PayoutsSection } from "./payouts-section";
import { StaffSection, type StaffUser } from "./staff-section";
import { StoreSection } from "./store-section";
import { Ask, FormProvider, primaryBtn, quietBtn, type FormContext } from "./ui";

const ICONS: Record<SectionKey, LucideIcon> = {
  store: Store, hours: Clock, delivery: Bike, payouts: Banknote, alerts: Bell, staff: Users, account: CircleUser,
};
const PATH = "/dashboard/settings";
const CANT_SAVE = "We couldn’t save your changes. Check your connection and try again.";

/**
 * Changes left behind by the browser's back button, which can't be stopped to
 * ask. They're waiting, still marked unsaved, when Settings is opened again.
 */
let leftBehind: { storeId: string; edits: Partial<SettingsForm> } | null = null;

export function SettingsClient({ restaurant, agreement, riderContact, staff: initialStaff, defaults, banks, bankNames }: {
  restaurant: SettingsRow;
  agreement: Agreement | null;
  riderContact: RiderContactStatus | null;
  staff: StaffUser | null | undefined;
  defaults: FeeDefaults;
  banks: { code: string; name: string }[];
  /** Short name for each bank code, for the line beside Payouts. */
  bankNames: Record<string, string>;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [supabase] = useState(() => createBrowserClient());

  // What's saved, and separately what's been typed. The form is one over the
  // other, so fresh data from the server never wipes what someone is typing,
  // and saving never writes back something they didn't touch.
  const [row, setRow] = useState(restaurant);
  const [rider, setRider] = useState(riderContact);
  const [staff, setStaff] = useState(initialStaff);
  useEffect(() => setRow(restaurant), [restaurant]);
  useEffect(() => setRider(riderContact), [riderContact]);
  useEffect(() => setStaff(initialStaff), [initialStaff]);

  const [edits, setEdits] = useState<Partial<SettingsForm>>(() => (leftBehind?.storeId === restaurant.id ? leftBehind.edits : {}));
  const saved = useMemo(() => formFromRow(row, rider?.customPhone ?? null), [row, rider]);
  const form = useMemo(() => ({ ...saved, ...edits }), [saved, edits]);
  const changed = useMemo(() => changedFields(saved, edits), [saved, edits]);
  const dirty = changed.length > 0;

  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [tried, setTried] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [resets, setResets] = useState(0);
  const [leavingTo, setLeavingTo] = useState<string | null>(null);

  const asked = params.get("section");
  const section = SECTIONS.find((s) => s.key === asked)?.key ?? null;
  const shown: SectionKey = section ?? "store";
  const heading = useRef<HTMLHeadingElement>(null);

  const go = useCallback((to: SectionKey | null) => {
    window.history.pushState(null, "", to ? `${PATH}?section=${to}` : PATH);
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  // Older links point at #bank-account.
  useEffect(() => {
    if (window.location.hash === "#bank-account") window.history.replaceState(null, "", `${PATH}?section=payouts`);
  }, []);

  const set = useCallback<FormContext["set"]>((field, value) => {
    setEdits((prev) => ({ ...prev, [field]: value }));
    setSaveError("");
    setJustSaved(false);
  }, []);

  const problems = useMemo(
    () => new Map(changed.map((f) => [f, fieldProblem(f, form)] as const).filter((p): p is [Field, string] => p[1] !== null)),
    [changed, form],
  );
  const context = useMemo<FormContext>(
    () => ({ form, set, error: (f) => (tried ? (problems.get(f) ?? null) : null) }),
    [form, set, tried, problems],
  );

  function discard() {
    setEdits({});
    setTried(false);
    setSaveError("");
    setResets((n) => n + 1);
  }

  /** True once everything changed is saved. Each part is marked saved on its own. */
  async function save(): Promise<boolean> {
    if (saving) return false;
    setTried(true);
    setSaveError("");
    const first = changed.find((f) => problems.has(f));
    if (first) {
      const where = FIELD_SECTION[first];
      if (where !== shown) go(where);
      setSaveError(problems.get(first)!);
      // Once it's drawn, bring the field out from behind the bar.
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>("[aria-invalid='true']");
        el?.scrollIntoView({ block: "center" });
        el?.focus({ preventScroll: true });
      }, 50);
      return false;
    }
    setSaving(true);
    const sent = form;
    let failed = "";
    for (const write of writesFor(changed, form)) {
      const problem = await send(write);
      if (problem) {
        failed = problem;
        continue;
      }
      setEdits((prev) => {
        const next = { ...prev };
        // Anything typed again while this was saving is still unsaved.
        for (const f of write.fields) if (next[f] === sent[f]) delete next[f];
        return next;
      });
    }
    setSaving(false);
    if (failed) {
      setSaveError(failed);
      return false;
    }
    setTried(false);
    setJustSaved(true);
    router.refresh();
    return true;
  }

  async function send({ to, body }: Write): Promise<string | null> {
    try {
      if (to === "store") {
        const { data, error } = await supabase.from("restaurants").update(body as never).eq("id", row.id).select("id");
        if (error || !data?.length) throw new Error(error?.message ?? "no row changed");
        setRow((r) => ({ ...r, ...body }));
        return null;
      }
      const res = await fetch(to, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      // 400 and 409 come with words meant for the owner; anything else doesn't.
      if (!res.ok) return [400, 409].includes(res.status) && data?.error ? String(data.error) : CANT_SAVE;
      if (to === "/api/merchant/rider-contact") setRider(data as RiderContactStatus);
      else if (to === "/api/merchant/location")
        setRow((r) => ({
          ...r,
          address: body.address as string,
          latitude: body.latitude as number,
          longitude: body.longitude as number,
          location_verified_at: new Date().toISOString(),
          // The database puts the pickup point back on the new address.
          pickup_label: null,
          pickup_lat: null,
        }));
      else setRow((r) => ({ ...r, ...body }));
      return null;
    } catch (e) {
      console.warn("[settings] save failed:", e);
      return CANT_SAVE;
    }
  }

  useEffect(() => {
    if (!justSaved) return;
    const t = setTimeout(() => setJustSaved(false), 2500);
    return () => clearTimeout(t);
  }, [justSaved]);

  // ── Leaving with something unsaved ──
  const dirtyEdits = useRef<Partial<SettingsForm> | null>(null);
  dirtyEdits.current = dirty ? edits : null;
  useEffect(() => {
    leftBehind = null;
    return () => {
      leftBehind = dirtyEdits.current ? { storeId: restaurant.id, edits: dirtyEdits.current } : null;
    };
  }, [restaurant.id]);

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (a.origin !== window.location.origin || a.pathname === PATH) return;
      e.preventDefault();
      e.stopPropagation();
      setLeavingTo(a.pathname + a.search + a.hash);
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  function leave() {
    dirtyEdits.current = null;
    setEdits({});
    router.push(leavingTo!);
  }

  async function signOut() {
    if (dirty && !window.confirm("Sign out without saving your changes?")) return;
    setEdits({});
    await supabase.auth.signOut();
    router.replace("/dashboard/login");
  }

  // ── What each line in the menu says ── (saved answers, not half-typed ones)
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const bankName = row.bank_code ? (bankNames[row.bank_code] ?? null) : null;
  const summaries = sectionSummaries({
    form: saved,
    acceptsOrders: row.accepts_orders,
    hasLogo: !!row.logo_url,
    hasAddress: !!row.address,
    defaults,
    bankName,
    bankLast4: row.bank_account_number?.slice(-4) ?? null,
    staffName: staff === undefined ? undefined : (staff?.full_name ?? null),
    agreementStatus: agreement?.status ?? null,
  });

  const touched = [...new Set(changed.map((f) => FIELD_SECTION[f]))];
  const label = (k: SectionKey) => SECTIONS.find((s) => s.key === k)!.label;
  const touchedNames = touched.map(label).join(", ").replace(/, ([^,]*)$/, " and $1");
  // Named only when the change isn't all on this page.
  const barText = saveError || (touched.length === 1 && touched[0] === section ? "Unsaved changes" : `Unsaved changes in ${touchedNames}`);
  const addressKey = `${row.address ?? ""}|${resets}`;

  return (
    <div className="min-h-screen bg-canvas pb-44 md:pb-28">
      <div className="mx-auto max-w-5xl px-4 md:px-8">
        <header className="flex items-center justify-between gap-3 pb-4 pt-5 md:pt-8">
          <div className="flex min-w-0 items-center gap-1">
            {section && (
              <button
                type="button"
                onClick={() => go(null)}
                aria-label="Back to Settings"
                className="-ml-2 flex size-10 flex-shrink-0 items-center justify-center rounded-full text-ink-700 hover:bg-ink-100 lg:hidden cursor-pointer"
              >
                <ChevronLeft size={24} />
              </button>
            )}
            <h1
              ref={heading}
              tabIndex={-1}
              className="truncate font-display text-[28px] font-extrabold leading-[34px] tracking-[-0.02em] text-ink-900 outline-none md:text-[34px] md:leading-10"
            >
              <span className="lg:hidden">{section ? label(section) : "Settings"}</span>
              <span className="hidden lg:inline">Settings</span>
            </h1>
          </div>
          {/* Opening and closing takes effect on its own, straight away. */}
          <StoreSwitch
            restaurantId={row.id}
            initialAcceptsOrders={row.accepts_orders}
            initialClosureMessage={row.closure_message ?? null}
            initialHistory={row.closure_message_history ?? []}
            openingHours={saved.hours}
            onChange={(acceptsOrders, message) => {
              setRow((r) => ({ ...r, accepts_orders: acceptsOrders, closure_message: message }));
              setEdits(({ closureMessage: _, ...rest }) => rest);
            }}
          />
        </header>

        <div className="lg:grid lg:grid-cols-[272px_minmax(0,1fr)] lg:items-start lg:gap-6">
          <nav aria-label="Settings" className={cn("lg:sticky lg:top-6 lg:block", section && "hidden")}>
            <ul className="overflow-hidden rounded-3xl border border-ink-200/70 bg-surface p-1.5">
              {SECTIONS.map(({ key, label: name }) => {
                const Icon = ICONS[key];
                const active = shown === key;
                const { text, todo } = summaries[key];
                return (
                  <li key={key}>
                    <a
                      href={`${PATH}?section=${key}`}
                      aria-current={active && section ? "page" : undefined}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                        e.preventDefault();
                        go(key);
                      }}
                      className={cn(
                        "flex min-h-[60px] items-center gap-3.5 rounded-[18px] px-3.5 py-2.5 transition-colors hover:bg-ink-25",
                        active && "lg:bg-leaf-50 lg:hover:bg-leaf-50",
                      )}
                    >
                      <Icon size={20} className={cn("flex-shrink-0 text-ink-500", active && "lg:text-leaf-700")} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold leading-5 text-ink-900">{name}</span>
                        <span className={cn("mt-0.5 flex items-center gap-1.5 text-[13px] leading-[18px]", todo ? "font-medium text-ink-900" : "text-ink-500")}>
                          {todo && <span aria-hidden className="size-1.5 flex-shrink-0 rounded-full bg-saffron-500" />}
                          <span className="truncate">{text}</span>
                        </span>
                      </span>
                      <ChevronRight size={18} className="flex-shrink-0 text-ink-400 lg:hidden" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <FormProvider value={context}>
            <div className={cn("space-y-4 lg:block", !section && "hidden")}>
              {shown === "store" && (
                <StoreSection
                  store={row}
                  images={{ logo: row.logo_url, photo: row.banner_url }}
                  addressVersion={addressKey}
                  onImages={(p) =>
                    setRow((r) => ({ ...r, ...("logo" in p && { logo_url: p.logo ?? null }), ...("photo" in p && { banner_url: p.photo ?? null }) }))
                  }
                  onNewPhoto={() => {
                    setRow((r) => ({ ...r, banner_focal_x: 50, banner_focal_y: 50, banner_focal_x_mobile: 50, banner_focal_y_mobile: 50 }));
                    setEdits(({ focalPhone: _a, focalComputer: _b, ...rest }) => rest);
                  }}
                />
              )}
              {shown === "hours" && <HoursSection acceptsOrders={row.accepts_orders} />}
              {shown === "delivery" && (
                <DeliverySection
                  store={row}
                  defaults={defaults}
                  riderContact={rider}
                  addressVersion={addressKey}
                  // Only whether there is a separate point matters here, not where.
                  onPickupPoint={(p) => setRow((r) => ({ ...r, pickup_label: p.label, pickup_lat: p.isStorefront ? null : (r.pickup_lat ?? r.latitude ?? 0) }))}
                />
              )}
              {shown === "payouts" && (
                <PayoutsSection store={row} banks={banks} bankName={bankName} onBank={(patch) => setRow((r) => ({ ...r, ...patch }))} />
              )}
              {shown === "alerts" && <AlertsSection ridersCallWhatsapp={!!rider?.live && form.rider.choice === "whatsapp"} />}
              {shown === "staff" && <StaffSection staff={staff} onStaff={setStaff} onRetry={() => router.refresh()} />}
              {shown === "account" && <AccountSection agreement={agreement} onSignOut={signOut} />}
            </div>
          </FormProvider>
        </div>
      </div>

      {(dirty || justSaved) && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-40 px-3 pb-3 md:bottom-0 md:left-60 md:pb-5">
          <div className="pointer-events-auto mx-auto flex max-w-xl items-center gap-2 rounded-2xl bg-elevated py-2.5 pl-4 pr-2.5 shadow-overlay ring-1 ring-ink-200 animate-fade-in">
            {dirty ? (
              <>
                <p role={saveError ? "alert" : "status"} className={cn("min-w-0 flex-1 text-[14px] font-medium leading-5", saveError ? "text-pepper-600" : "text-ink-900")}>
                  {barText}
                </p>
                <button type="button" onClick={discard} disabled={saving} className="h-11 flex-shrink-0 rounded-full px-3 text-[15px] font-semibold text-ink-600 hover:bg-ink-50 disabled:opacity-60 cursor-pointer">
                  Undo
                </button>
                <button type="button" onClick={() => void save()} disabled={saving} className={cn(primaryBtn, "flex-shrink-0")}>
                  {saving ? "Saving…" : "Save"}
                </button>
              </>
            ) : (
              <p role="status" className="flex h-11 items-center gap-2 text-[15px] font-semibold text-success-700">
                <Check size={18} /> Saved
              </p>
            )}
          </div>
        </div>
      )}

      {leavingTo && (
        <Ask
          title="Save your changes?"
          onClose={() => !saving && setLeavingTo(null)}
          actions={
            <>
              <button
                type="button"
                disabled={saving}
                className={cn(primaryBtn, "h-12")}
                onClick={async () => {
                  if (await save()) router.push(leavingTo);
                  else setLeavingTo(null);
                }}
              >
                {saving ? "Saving…" : "Save and leave"}
              </button>
              <button type="button" disabled={saving} onClick={leave} className="h-11 rounded-full text-[15px] font-semibold text-pepper-600 hover:bg-pepper-50 cursor-pointer">
                Leave without saving
              </button>
              <button type="button" disabled={saving} onClick={() => setLeavingTo(null)} className={quietBtn}>Keep editing</button>
            </>
          }
        >
          You changed something in {touchedNames} and haven’t saved it.
        </Ask>
      )}
    </div>
  );
}
