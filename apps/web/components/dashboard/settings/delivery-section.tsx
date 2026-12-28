"use client";

import { formatKobo, formatPhoneDisplay, normalizeNigerianMobile, type DispatchPolicy, type RiderContactStatus } from "@foodo/utils";
import { PickupPointPicker } from "@/components/shared/pickup-point-picker";
import { deliveryFeeAt, fieldProblem, whatsappToE164, type FeeDefaults, type SettingsRow } from "@/lib/settings-form";
import { Card, ErrorNote, RadioCard, SwitchRow, TextField, useForm } from "./ui";

const POLICIES: { value: DispatchPolicy; title: string; note: string }[] = [
  {
    value: "platform",
    title: "Foodo delivers for me",
    note: "We send a rider for every order, timed to arrive as the food is ready. You cook and mark it ready.",
  },
  { value: "in_house", title: "I use my own riders", note: "Your riders take every delivery. We never send one." },
  {
    value: "hybrid",
    title: "Both. I choose for each order",
    note: "When you mark an order ready, you pick your rider or one of ours.",
  },
];

export function DeliverySection({ store, defaults, riderContact, addressVersion, onPickupPoint }: {
  store: SettingsRow;
  defaults: FeeDefaults;
  riderContact: RiderContactStatus | null;
  /** Changes with the address, which puts the pickup point back on it. */
  addressVersion: string;
  onPickupPoint: (next: { label: string | null; isStorefront: boolean }) => void;
}) {
  const { form, set, error } = useForm();
  const locked = !!store.dispatch_policy_locked_at;
  const naira = (kobo: number) => (kobo / 100).toLocaleString("en-NG");
  const feesValid = !(["baseFee", "perKm", "maxFee", "radius"] as const).some((f) => fieldProblem(f, form));

  return (
    <>
      <Card title="Delivery and pickup" note="How customers can get their food. Keep at least one on.">
        <SwitchRow title="Delivery" on={form.acceptsDelivery} onChange={(v) => set("acceptsDelivery", v)} />
        <SwitchRow title="Pickup" note="Customers come and collect." on={form.acceptsPickup} onChange={(v) => set("acceptsPickup", v)} />
        {!form.acceptsDelivery && !form.acceptsPickup && <ErrorNote>Keep delivery or pickup on.</ErrorNote>}
      </Card>

      <Card
        title="Who delivers"
        note={locked ? "Your Foodo account manager set this. Get in touch to change it." : undefined}
      >
        <div role="radiogroup" aria-label="Who delivers" className="space-y-2">
          {POLICIES.map((p) => (
            <RadioCard key={p.value} name="policy" title={p.title} note={p.note} checked={form.policy === p.value} disabled={locked} onSelect={() => set("policy", p.value)} />
          ))}
        </div>
      </Card>

      <Card title="Delivery price" note="A starting price, plus an amount for each kilometre. Leave a box empty to use Foodo’s price, shown in grey.">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Starting price" before="₦" inputMode="decimal" placeholder={naira(defaults.baseKobo)} value={form.baseFee} onChange={(v) => set("baseFee", v)} error={error("baseFee")} />
          <TextField label="For each km" before="₦" inputMode="decimal" placeholder={naira(defaults.perKmKobo)} value={form.perKm} onChange={(v) => set("perKm", v)} error={error("perKm")} />
          <TextField label="Never more than" before="₦" inputMode="decimal" placeholder={naira(defaults.maxKobo)} value={form.maxFee} onChange={(v) => set("maxFee", v)} error={error("maxFee")} />
          <TextField label="How far you deliver" after="km" inputMode="numeric" placeholder={String(defaults.radiusKm)} value={form.radius} onChange={(v) => set("radius", v)} error={error("radius")} />
        </div>
        <div className="rounded-2xl bg-ink-50 p-4">
          <p className="text-[13px] font-medium text-ink-500">What customers pay</p>
          <dl className="mt-2 grid grid-cols-3 gap-2">
            {[3, 7, 15].map((km) => {
              const fee = deliveryFeeAt(km, form, defaults);
              return (
                <div key={km}>
                  <dt className="text-[13px] text-ink-500">{km} km away</dt>
                  <dd className="mt-0.5 font-display text-[18px] font-bold leading-6 tabular-nums text-ink-900">
                    {!feesValid ? "—" : fee === null ? <span className="text-ink-500">Too far</span> : formatKobo(fee)}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </Card>

      <Card title="Minimum order">
        <TextField
          label="Smallest food total"
          hint="Before delivery. Leave it empty for no minimum."
          before="₦"
          inputMode="decimal"
          placeholder="0"
          value={form.minOrder}
          onChange={(v) => set("minOrder", v)}
          error={error("minOrder")}
        />
      </Card>

      {store.location_verified_at && (
        <Card
          title="Where riders stop"
          note="Riders get a street name, not your restaurant’s name. Check what they’re told, and move the pin to your entrance if it’s wrong."
        >
          <PickupPointPicker
            key={addressVersion}
            endpoint="/api/merchant/pickup-point"
            initialLabel={store.pickup_label ?? null}
            initialIsStorefront={store.pickup_lat == null}
            onSaved={onPickupPoint}
          />
        </Card>
      )}

      {riderContact && <RiderContact status={riderContact} />}
    </>
  );
}

function RiderContact({ status }: { status: RiderContactStatus }) {
  const { form, set, error } = useForm();
  const rider = form.rider;
  // What's typed under Alerts, saved or not, since both save together.
  const whatsapp = normalizeNigerianMobile(whatsappToE164(form.whatsapp) ?? "");
  return (
    <Card
      title="Who riders call"
      note={
        status.live
          ? "When a Foodo rider comes to collect. Choose a phone someone answers while you’re open."
          : "Riders call Foodo for now, and we pass it on. Choose your number and we’ll use it once your store is switched over."
      }
    >
      <div role="radiogroup" aria-label="Who riders call" className="space-y-2">
        <RadioCard
          name="rider"
          title="Your WhatsApp number"
          note={whatsapp ? formatPhoneDisplay(whatsapp) : form.whatsapp.trim() ? "Riders need a Nigerian mobile number." : "Add it in Alerts first."}
          checked={rider.choice === "whatsapp"}
          onSelect={() => set("rider", { ...rider, choice: "whatsapp" })}
        />
        <RadioCard
          name="rider"
          title="Another number"
          note="Like your kitchen or front desk."
          checked={rider.choice === "custom"}
          onSelect={() => set("rider", { ...rider, choice: "custom" })}
        >
          {rider.choice === "custom" && (
            <TextField label="Number" type="tel" placeholder="0803 123 4567" value={rider.custom} onChange={(custom) => set("rider", { choice: "custom", custom })} error={error("rider")} />
          )}
        </RadioCard>
      </div>
      {rider.choice === "whatsapp" && !whatsapp && (
        <p className="rounded-xl bg-saffron-50 px-3.5 py-2.5 text-[14px] leading-5 text-ink-700">Without a working number, riders keep calling Foodo.</p>
      )}
    </Card>
  );
}
