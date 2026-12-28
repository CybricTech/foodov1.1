"use client";

import { Card, TextField, useForm } from "./ui";

export function AlertsSection({ ridersCallWhatsapp }: { ridersCallWhatsapp: boolean }) {
  const { form, set, error } = useForm();
  return (
    <Card title="New order alerts" note="We’ll tell you the moment an order comes in.">
      <TextField
        label="WhatsApp number"
        type="tel"
        autoComplete="tel"
        placeholder="0803 123 4567"
        value={form.whatsapp}
        onChange={(v) => set("whatsapp", v)}
        error={error("whatsapp")}
        hint={
          !form.whatsapp.trim()
            ? "Leave it empty and we’ll text you instead."
            : ridersCallWhatsapp
              ? "Riders collecting your orders call this number too. You can change that in Delivery."
              : undefined
        }
      />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="orders@yourrestaurant.com"
        value={form.email}
        onChange={(v) => set("email", v)}
        error={error("email")}
        hint={form.email.trim() ? undefined : "Leave it empty for no emails."}
      />
    </Card>
  );
}
