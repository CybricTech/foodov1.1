"use client";

import { useRef, useState } from "react";
import { Check, ExternalLink, ImagePlus } from "lucide-react";
import { cn } from "@foodo/ui";
import { createBrowserClient } from "@/lib/supabase/client";
import { compressImage } from "@/lib/images";
import { AddressPicker } from "@/components/shared/address-picker";
import type { SettingsRow } from "@/lib/settings-form";
import { StorePreview } from "./store-preview";
import { Card, ErrorNote, TextField, inputCls, quietBtn, useForm } from "./ui";

export type Images = { logo: string | null; photo: string | null };

const LIMIT_MB = { logo: 2, photo: 5 } as const;

export function StoreSection({
  store,
  images,
  addressVersion,
  onImages,
  onNewPhoto,
}: {
  store: SettingsRow;
  images: Images;
  /** Changes when an address is saved or discarded, so the picker starts again. */
  addressVersion: string;
  onImages: (patch: Partial<Images>) => void;
  /** A new photo starts centred. */
  onNewPhoto: () => void;
}) {
  const { form, set, error } = useForm();
  const [supabase] = useState(() => createBrowserClient());
  const [busy, setBusy] = useState<keyof Images | null>(null);
  const [imageError, setImageError] = useState("");
  const [done, setDone] = useState("");
  const logoInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  async function write(kind: keyof Images, url: string | null) {
    const patch =
      kind === "logo"
        ? { logo_url: url }
        : {
            banner_url: url,
            ...(url && { banner_focal_x: 50, banner_focal_y: 50, banner_focal_x_mobile: 50, banner_focal_y_mobile: 50 }),
          };
    const { data, error: e } = await supabase.from("restaurants").update(patch).eq("id", store.id).select("id");
    if (e || !data?.length) throw new Error(e?.message ?? "no row changed");
    onImages({ [kind]: url });
    if (kind === "photo" && url) onNewPhoto();
  }

  async function upload(kind: keyof Images, file: File) {
    setImageError("");
    setDone("");
    if (!file.type.startsWith("image/")) return setImageError("Choose a photo: JPG, PNG or WebP.");
    if (file.size > LIMIT_MB[kind] * 1024 * 1024) return setImageError(`That photo is too big. Choose one under ${LIMIT_MB[kind]} MB.`);
    setBusy(kind);
    try {
      const small = await compressImage(file, kind === "photo" ? { maxEdge: 2000 } : undefined);
      const path = `${store.id}/${kind === "logo" ? "logo" : "banner"}-${Date.now()}.${small.name.split(".").pop() ?? "jpg"}`;
      const { error: e } = await supabase.storage.from("menu-images").upload(path, small, { contentType: small.type });
      if (e) throw e;
      await write(kind, supabase.storage.from("menu-images").getPublicUrl(path).data.publicUrl);
      setDone(kind === "logo" ? "Your new logo is live." : "Your new photo is live.");
    } catch (e) {
      console.warn("[settings] photo not saved:", e);
      setImageError("We couldn’t save that photo. Check your connection and try again.");
    }
    setBusy(null);
  }

  async function remove(kind: keyof Images) {
    setImageError("");
    setDone("");
    setBusy(kind);
    try {
      await write(kind, null);
    } catch (e) {
      console.warn("[settings] photo not removed:", e);
      setImageError("We couldn’t remove that. Check your connection and try again.");
    }
    setBusy(null);
  }

  const picker = (kind: keyof Images, ref: React.RefObject<HTMLInputElement>, title: string, hint: string) => (
    <div>
      <p className="text-[14px] font-medium text-ink-700">{title}</p>
      <p className="mt-0.5 text-[13px] leading-5 text-ink-500">{hint}</p>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={title}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(kind, file);
          e.target.value = "";
        }}
      />
      <div className="mt-2 flex items-center gap-1">
        <button type="button" disabled={!!busy} onClick={() => ref.current?.click()} className={cn(quietBtn, "!h-10 !px-4 !text-[14px]")}>
          <ImagePlus size={16} />
          {busy === kind ? "Saving…" : images[kind] ? "Change" : "Add"}
        </button>
        {images[kind] && (
          <button
            type="button"
            disabled={!!busy}
            onClick={() => remove(kind)}
            aria-label={`Remove ${title.toLowerCase()}`}
            className="h-10 rounded-full px-3 text-[14px] font-semibold text-pepper-600 hover:bg-pepper-50 disabled:opacity-60 cursor-pointer"
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );

  const validColor = /^#[0-9A-Fa-f]{6}$/.test(form.color.trim());

  return (
    <>
      <Card
        title="How it looks"
        aside={
          <a
            href={`/${store.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-[14px] font-semibold text-leaf-700 hover:underline underline-offset-4"
          >
            See your store <ExternalLink size={14} />
          </a>
        }
      >
        <StorePreview
          name={form.name}
          description={form.description}
          color={validColor ? form.color.trim() : "#0D5C45"}
          logo={images.logo}
          photo={images.photo}
          phone={form.focalPhone}
          computer={form.focalComputer}
          onPhone={(p) => set("focalPhone", p)}
          onComputer={(p) => set("focalComputer", p)}
        />

        <div className="grid gap-5 sm:grid-cols-3">
          {picker("logo", logoInput, "Logo", "Square works best.")}
          {picker("photo", photoInput, "Cover photo", "Wide, and your best dish.")}
          <div>
            <label htmlFor="brand-colour" className="text-[14px] font-medium text-ink-700">Your colour</label>
            <p className="mt-0.5 text-[13px] leading-5 text-ink-500">For buttons in your store.</p>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="color"
                aria-label="Pick your colour"
                value={validColor ? form.color.trim() : "#0D5C45"}
                onChange={(e) => set("color", e.target.value)}
                className="size-10 flex-shrink-0 cursor-pointer rounded-xl border border-ink-200 bg-surface p-1"
              />
              <input
                id="brand-colour"
                value={form.color}
                onChange={(e) => set("color", e.target.value)}
                maxLength={7}
                spellCheck={false}
                aria-invalid={!!error("color")}
                className={cn(inputCls, "!h-10 min-w-0 uppercase", error("color") && "!ring-pepper-500")}
              />
            </div>
            {error("color") && <p className="mt-1.5 text-[13px] text-pepper-600">{error("color")}</p>}
          </div>
        </div>
        {imageError && <ErrorNote>{imageError}</ErrorNote>}
        {done && !imageError && (
          <p role="status" className="flex items-center gap-1.5 text-[14px] font-medium text-success-700">
            <Check size={16} /> {done}
          </p>
        )}
      </Card>

      <Card title="Details">
        <TextField label="Restaurant name" value={form.name} onChange={(v) => set("name", v)} error={error("name")} maxLength={120} />
        <TextField
          label="Description"
          hint="A line or two under your name. What are you known for?"
          multiline
          value={form.description}
          onChange={(v) => set("description", v)}
        />
        <TextField label="Phone" type="tel" value={form.phone} onChange={(v) => set("phone", v)} placeholder="0803 123 4567" />
      </Card>

      <Card
        title="Address"
        note="Customers see it on your store, delivery prices are measured from it, and riders collect from it."
      >
        <AddressPicker
          key={addressVersion}
          initialAddress={form.address?.address ?? store.address ?? null}
          initialLat={form.address?.lat ?? store.latitude ?? null}
          initialLng={form.address?.lng ?? store.longitude ?? null}
          initialVerified={!!form.address || !!store.location_verified_at}
          label="Store address"
          hint="Start typing, then choose your address from the list."
          onSelect={(a) => set("address", a)}
          onInvalidate={() => set("address", null)}
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="City" value={form.city} onChange={(v) => set("city", v)} placeholder="Abuja" />
          <TextField label="State" value={form.state} onChange={(v) => set("state", v)} placeholder="FCT" />
        </div>
      </Card>

      <Card title="Social pages" note="Linked from your store. Paste a link or type your name, like @yourname.">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Instagram" value={form.instagram} onChange={(v) => set("instagram", v)} error={error("instagram")} autoCapitalize="none" spellCheck={false} />
          <TextField label="Facebook" value={form.facebook} onChange={(v) => set("facebook", v)} error={error("facebook")} autoCapitalize="none" spellCheck={false} />
          <TextField label="X" value={form.twitter} onChange={(v) => set("twitter", v)} error={error("twitter")} autoCapitalize="none" spellCheck={false} />
          <TextField label="YouTube" value={form.youtube} onChange={(v) => set("youtube", v)} error={error("youtube")} autoCapitalize="none" spellCheck={false} />
        </div>
      </Card>
    </>
  );
}
