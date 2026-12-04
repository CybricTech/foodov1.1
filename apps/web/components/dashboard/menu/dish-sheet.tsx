"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ImagePlus, Link2, Plus, Search, X } from "lucide-react";
import { cn } from "@foodo/ui";
import { MENU_IMAGE_MAX_SIZE_BYTES } from "@foodo/utils";
import type { MenuCategory, MenuItemWithOptions } from "@foodo/database";
import { createBrowserClient } from "@/lib/supabase/client";
import { compressImage } from "@/lib/images";
import { koboToInput, parseNairaToKobo, sizeGroup } from "@/lib/menu/menu-logic";

interface DraftChoice {
  name: string;
  priceNgn: string;
  /** Set when this choice mirrors a reusable add-on item (name + availability). */
  linkedItemId: string | null;
}
interface DraftGroup {
  name: string;
  isRequired: boolean;
  /** null = no limit */
  maxSelections: number | null;
  choices: DraftChoice[];
}
interface DraftSize {
  name: string;
  priceNgn: string;
}

export type DeleteResult = "deleted" | "has-orders" | "failed";

const fieldBase =
  "rounded-xl bg-surface px-3.5 py-3 text-base text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-focus";
const field = `${fieldBase} w-full`;
const label = "mb-1.5 block text-sm font-medium text-ink-700";
const hint = "mt-1.5 text-sm text-ink-500";

/**
 * Add or edit one menu item. Photo, name, price and category come first:
 * that's a complete item. Everything else sits in sections that stay closed
 * until they're needed, each saying what it's set to.
 *
 * Saving keeps the existing write path: the item row, then its option groups
 * replaced wholesale (sizes are a required, pick-one group on a ₦0 item).
 */
export function DishSheet({
  restaurantId,
  categories,
  item,
  defaultCategoryId,
  addons,
  addonCategory,
  schedulingEnabled,
  onClose,
  onSaved,
  onDelete,
  onTurnOff,
  onAddonCreated,
  onCategoryCreated,
}: {
  restaurantId: string;
  categories: MenuCategory[];
  item: MenuItemWithOptions | null;
  defaultCategoryId: string | null;
  addons: { id: string; name: string }[];
  addonCategory: MenuCategory | null;
  /** Made to order reuses the pre-order pipeline, so it needs pre-orders on. */
  schedulingEnabled: boolean;
  onClose: () => void;
  onSaved: (item: MenuItemWithOptions) => void;
  onDelete: (item: MenuItemWithOptions) => Promise<DeleteResult>;
  onTurnOff: (item: MenuItemWithOptions) => void;
  onAddonCreated: (item: MenuItemWithOptions) => void;
  onCategoryCreated: (category: MenuCategory) => void;
}) {
  const [supabase] = useState(() => createBrowserClient());
  const fileRef = useRef<HTMLInputElement>(null);
  const raw = item as
    | (MenuItemWithOptions & {
        show_new_badge?: boolean;
        prep_time_minutes?: number | null;
        is_made_to_order?: boolean;
        made_to_order_lead_hours?: number | null;
      })
    | null;

  // ── The basics ──
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const sellingCategories = categories.filter((c) => !c.is_addon_group);
  const [categoryId, setCategoryId] = useState(
    item && !item.is_addon_only ? (item.category_id ?? "") : (defaultCategoryId ?? sellingCategories[0]?.id ?? ""),
  );
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState(item?.image_url ?? "");
  const [priceNgn, setPriceNgn] = useState(item && item.price_kobo > 0 ? koboToInput(item.price_kobo) : "");

  // ── Sizes ──
  const existingSizes = item ? sizeGroup(item) : undefined;
  const [hasSizes, setHasSizes] = useState(!!existingSizes);
  const [sizesLabel, setSizesLabel] = useState(existingSizes?.name ?? "Choose a size");
  const [sizes, setSizes] = useState<DraftSize[]>(
    existingSizes?.choices.map((c) => ({ name: c.name, priceNgn: koboToInput(c.price_modifier_kobo ?? 0) })) ?? [
      { name: "", priceNgn: "" },
      { name: "", priceNgn: "" },
    ],
  );

  // ── Choices and add-ons ──
  const [groups, setGroups] = useState<DraftGroup[]>(
    (item?.options ?? [])
      .filter((o) => o.id !== existingSizes?.id)
      .map((o) => ({
        name: o.name,
        isRequired: o.is_required,
        maxSelections: o.max_selections,
        choices: o.choices.map((c) => ({
          name: c.name,
          priceNgn: koboToInput(c.price_modifier_kobo ?? 0),
          linkedItemId: c.linked_item_id ?? null,
        })),
      })),
  );
  const [localAddons, setLocalAddons] = useState(addons);
  const [addonCatId, setAddonCatId] = useState<string | null>(addonCategory?.id ?? null);

  // ── Kitchen and storefront ──
  const [prepMinutes, setPrepMinutes] = useState(raw?.prep_time_minutes != null ? String(raw.prep_time_minutes) : "");
  const [madeToOrder, setMadeToOrder] = useState(raw?.is_made_to_order ?? false);
  const [leadHours, setLeadHours] = useState(
    raw?.made_to_order_lead_hours != null ? String(raw.made_to_order_lead_hours) : "24",
  );
  const [trackStock, setTrackStock] = useState(item?.track_inventory ?? false);
  const [stock, setStock] = useState(item?.stock_quantity != null ? String(item.stock_quantity) : "");
  const [featured, setFeatured] = useState(item?.is_featured ?? false);
  const [newBadge, setNewBadge] = useState(raw?.show_new_badge ?? false);
  const [addonOnly, setAddonOnly] = useState(item?.is_addon_only ?? false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteState, setDeleteState] = useState<"idle" | "deleting" | DeleteResult>("idle");

  // Escape closes, like every other sheet in the dashboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !saving && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  /** Find or create the reserved "Add-ons" category. */
  async function ensureAddonCategory(): Promise<string> {
    if (addonCatId) return addonCatId;
    const { data: cat, error: e } = await supabase
      .from("menu_categories")
      .insert({ restaurant_id: restaurantId, name: "Add-ons", display_order: 999, is_addon_group: true })
      .select("*")
      .single();
    if (e) throw e;
    setAddonCatId(cat.id);
    onCategoryCreated(cat as MenuCategory);
    return cat.id;
  }

  /** Create a reusable add-on inline and return it for linking. */
  async function createAddon(rawName: string): Promise<{ id: string; name: string } | null> {
    const addonName = rawName.trim();
    if (!addonName) return null;
    try {
      const catId = await ensureAddonCategory();
      const { data: created, error: e } = await supabase
        .from("menu_items")
        .insert({
          restaurant_id: restaurantId,
          name: addonName,
          price: 0,
          price_kobo: 0,
          category_id: catId,
          is_addon_only: true,
          is_available: true,
          display_order: 0,
        })
        .select("*, options:menu_item_options(*, choices:menu_item_option_choices(*))")
        .single();
      if (e) throw e;
      const addon = { id: created.id, name: created.name };
      setLocalAddons((prev) => [...prev, addon]);
      onAddonCreated(created as unknown as MenuItemWithOptions);
      return addon;
    } catch {
      setError(`Couldn’t create “${addonName}”. Try again.`);
      return null;
    }
  }

  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MENU_IMAGE_MAX_SIZE_BYTES) {
      setError(`That photo is over ${MENU_IMAGE_MAX_SIZE_BYTES / (1024 * 1024)} MB. Choose a smaller one.`);
      return;
    }
    setError("");
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function validate(): string | null {
    if (!name.trim()) return "Give this item a name.";
    if (addonOnly) return null;
    if (hasSizes) {
      const valid = sizes.filter((s) => s.name.trim() && parseNairaToKobo(s.priceNgn) !== null);
      if (valid.length < 2) return "Add at least two sizes, each with a price.";
    } else {
      const kobo = parseNairaToKobo(priceNgn);
      if (kobo === null || kobo <= 0) return "Add a price.";
    }
    if (madeToOrder) {
      const h = parseInt(leadHours, 10);
      if (!Number.isFinite(h) || h <= 0) return "Say how many hours’ notice this item needs.";
    }
    if (trackStock && stock.trim()) {
      const q = parseInt(stock, 10);
      if (!Number.isFinite(q) || q < 0) return "Stock should be a whole number.";
    }
    return null;
  }

  async function save() {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError("");
    try {
      let imageUrl = imagePreview ? (item?.image_url ?? null) : null;
      if (imageFile) {
        const compressed = await compressImage(imageFile);
        // UUID keys: raw filenames can hold characters Storage rejects.
        const ext = compressed.name.split(".").pop()?.toLowerCase() || "webp";
        const path = `${restaurantId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage.from("menu-images").upload(path, compressed, { upsert: true });
        if (upErr) throw upErr;
        imageUrl = supabase.storage.from("menu-images").getPublicUrl(path).data.publicUrl;
      }

      const priceKobo = addonOnly || hasSizes ? 0 : (parseNairaToKobo(priceNgn) ?? 0);
      const payload = {
        restaurant_id: restaurantId,
        name: name.trim(),
        description: description.trim() || null,
        price_kobo: priceKobo,
        category_id: addonOnly ? await ensureAddonCategory() : categoryId || null,
        image_url: imageUrl,
        // Add-ons never appear on the storefront by themselves.
        is_featured: addonOnly ? false : featured,
        show_new_badge: addonOnly ? false : newBadge,
        is_addon_only: addonOnly,
        prep_time_minutes: prepMinutes.trim() ? parseInt(prepMinutes, 10) || null : null,
        is_made_to_order: addonOnly ? false : madeToOrder,
        made_to_order_lead_hours: !addonOnly && madeToOrder ? parseInt(leadHours, 10) : null,
        track_inventory: trackStock,
        stock_quantity: trackStock ? Math.max(0, parseInt(stock, 10) || 0) : null,
      };

      let itemId: string;
      if (item) {
        const { data, error: e } = await supabase.from("menu_items").update(payload).eq("id", item.id).select("id").single();
        if (e) throw e;
        itemId = data.id;
        await supabase.from("menu_item_options").delete().eq("menu_item_id", itemId);
      } else {
        const { data, error: e } = await supabase
          .from("menu_items")
          .insert({ ...payload, display_order: 0, price: priceKobo })
          .select("id")
          .single();
        if (e) throw e;
        itemId = data.id;
      }

      if (!addonOnly && hasSizes) {
        const valid = sizes.filter((s) => s.name.trim() && parseNairaToKobo(s.priceNgn) !== null);
        const { data: opt, error: e } = await supabase
          .from("menu_item_options")
          .insert({
            restaurant_id: restaurantId,
            menu_item_id: itemId,
            name: sizesLabel.trim() || "Choose a size",
            is_required: true,
            min_selections: 1,
            max_selections: 1,
          })
          .select("id")
          .single();
        if (e) throw e;
        const { error: ce } = await supabase.from("menu_item_option_choices").insert(
          valid.map((s) => ({
            restaurant_id: restaurantId,
            option_id: opt.id,
            name: s.name.trim(),
            price_modifier_kobo: parseNairaToKobo(s.priceNgn) ?? 0,
            is_available: true,
          })),
        );
        if (ce) throw ce;
      }

      for (const g of addonOnly ? [] : groups) {
        if (!g.name.trim()) continue;
        const { data: opt, error: e } = await supabase
          .from("menu_item_options")
          .insert({
            restaurant_id: restaurantId,
            menu_item_id: itemId,
            name: g.name.trim(),
            is_required: g.isRequired,
            min_selections: g.isRequired ? 1 : 0,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            max_selections: g.maxSelections as any,
          })
          .select("id")
          .single();
        if (e) throw e;
        const valid = g.choices.filter((c) => c.name.trim() || c.linkedItemId);
        if (valid.length > 0) {
          const { error: ce } = await supabase.from("menu_item_option_choices").insert(
            valid.map((c) => ({
              restaurant_id: restaurantId,
              option_id: opt.id,
              name: c.name.trim(),
              price_modifier_kobo: parseNairaToKobo(c.priceNgn || "0") ?? 0,
              is_available: true,
              // A DB trigger mirrors name + availability from the linked add-on.
              linked_item_id: c.linkedItemId ?? null,
            })),
          );
          if (ce) throw ce;
        }
      }

      const { data: full, error: fe } = await supabase
        .from("menu_items")
        .select("*, options:menu_item_options(*, choices:menu_item_option_choices(*))")
        .eq("id", itemId)
        .single();
      if (fe) throw fe;
      onSaved(full as unknown as MenuItemWithOptions);
    } catch {
      setError("Couldn’t save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!item) return;
    setDeleteState("deleting");
    const result = await onDelete(item);
    setDeleteState(result);
  }

  // ── Section summaries: what each closed section is set to ──
  const groupCount = groups.filter((g) => g.name.trim()).length;
  const sizeCount = sizes.filter((s) => s.name.trim()).length;
  const storefrontBits = addonOnly
    ? ["Only as an add-on"]
    : [featured && "Featured", newBadge && "New tag"].filter(Boolean);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-scrim/40 backdrop-blur-sm sm:items-stretch" onClick={() => !saving && onClose()}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={item ? item.name : "New item"}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[100dvh] w-full flex-col bg-elevated shadow-overlay sm:h-auto sm:w-[480px]"
      >
        <header className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <h2 className="truncate font-display text-xl font-bold text-ink-900">{item ? item.name : "New item"}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex size-9 flex-shrink-0 items-center justify-center rounded-full bg-ink-50 text-ink-500 hover:bg-ink-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 pb-8">
          {/* Photo */}
          <div className="relative">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={cn(
                "flex aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-2xl cursor-pointer",
                imagePreview ? "bg-ink-100" : "bg-ink-50 ring-1 ring-inset ring-ink-200 hover:bg-ink-100",
              )}
              aria-label={imagePreview ? "Replace photo" : "Add a photo"}
            >
              {imagePreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imagePreview} alt="" className="size-full object-cover" />
              ) : (
                <span className="flex flex-col items-center gap-2 text-ink-500">
                  <ImagePlus size={26} />
                  <span className="text-[15px] font-semibold text-ink-700">Add a photo</span>
                  <span className="text-sm">Items with photos sell better.</span>
                </span>
              )}
            </button>
            {imagePreview && (
              <div className="absolute right-3 bottom-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="h-9 rounded-full bg-scrim/70 px-3.5 text-sm font-semibold text-white backdrop-blur hover:bg-scrim/80 cursor-pointer"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImagePreview("");
                    setImageFile(null);
                  }}
                  className="h-9 rounded-full bg-scrim/70 px-3.5 text-sm font-semibold text-white backdrop-blur hover:bg-scrim/80 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
          </div>

          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="dish-name" className={label}>
                Name
              </label>
              <input
                id="dish-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jollof Rice"
                autoFocus={!item}
                className={field}
              />
            </div>

            {!addonOnly && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="dish-price" className={label}>
                    Price
                  </label>
                  {hasSizes ? (
                    <p className="flex h-[50px] items-center rounded-xl bg-ink-50 px-3.5 text-[15px] text-ink-500">By size</p>
                  ) : (
                    <div className="relative">
                      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-base text-ink-500">₦</span>
                      <input
                        id="dish-price"
                        value={priceNgn}
                        onChange={(e) => setPriceNgn(e.target.value)}
                        inputMode="decimal"
                        placeholder="2,500"
                        className={cn(field, "pl-8 tabular-nums")}
                      />
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="dish-category" className={label}>
                    Category
                  </label>
                  <select
                    id="dish-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className={cn(field, "cursor-pointer")}
                  >
                    <option value="">None</option>
                    {sellingCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="dish-description" className={label}>
                Description <span className="font-normal text-ink-500">(optional)</span>
              </label>
              <textarea
                id="dish-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Smoky party jollof, fried plantain on the side."
                className={cn(field, "resize-none")}
              />
            </div>
          </div>

          {/* Everything else, closed until needed */}
          <div className="mt-6 divide-y divide-ink-100 border-y border-ink-100">
            {!addonOnly && (
              <Section title="Sizes" summary={hasSizes ? `${sizeCount} sizes` : "One size"} defaultOpen={hasSizes}>
                <Toggle
                  checked={hasSizes}
                  onChange={setHasSizes}
                  title="Sold in different sizes"
                  detail="Customers pick one, like a small or large plate. Each size has its own price."
                />
                {hasSizes && (
                  <div className="mt-4 space-y-3">
                    <div>
                      <label htmlFor="sizes-label" className={label}>
                        What customers are asked
                      </label>
                      <input
                        id="sizes-label"
                        value={sizesLabel}
                        onChange={(e) => setSizesLabel(e.target.value)}
                        placeholder="Choose a size"
                        className={field}
                      />
                    </div>
                    {sizes.map((s, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input
                          value={s.name}
                          onChange={(e) => setSizes((p) => p.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                          placeholder={i === 0 ? "Regular" : i === 1 ? "Large" : "Size"}
                          aria-label={`Size ${i + 1} name`}
                          className={cn(field, "flex-1")}
                        />
                        <div className="relative w-32 flex-shrink-0">
                          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-500">₦</span>
                          <input
                            value={s.priceNgn}
                            onChange={(e) =>
                              setSizes((p) => p.map((x, j) => (j === i ? { ...x, priceNgn: e.target.value } : x)))
                            }
                            inputMode="decimal"
                            placeholder="0"
                            aria-label={`Size ${i + 1} price`}
                            className={cn(field, "pl-7 tabular-nums")}
                          />
                        </div>
                        <RemoveButton
                          label={`Remove size ${i + 1}`}
                          disabled={sizes.length <= 2}
                          onClick={() => setSizes((p) => p.filter((_, j) => j !== i))}
                        />
                      </div>
                    ))}
                    <AddLink onClick={() => setSizes((p) => [...p, { name: "", priceNgn: "" }])}>Add a size</AddLink>
                  </div>
                )}
              </Section>
            )}

            {!addonOnly && (
              <Section
                title="Choices and add-ons"
                summary={groupCount === 0 ? "None" : `${groupCount} ${groupCount === 1 ? "group" : "groups"}`}
                defaultOpen={false}
              >
                <p className="text-sm text-ink-500">
                  Questions customers answer when they add this item, like “Choose your protein” or “Extras”.
                </p>
                <div className="mt-4 space-y-3">
                  {groups.map((g, gi) => (
                    <ChoiceGroupEditor
                      key={gi}
                      group={g}
                      addons={localAddons.filter((a) => a.id !== item?.id)}
                      onChange={(patch) => setGroups((p) => p.map((x, j) => (j === gi ? { ...x, ...patch } : x)))}
                      onRemove={() => setGroups((p) => p.filter((_, j) => j !== gi))}
                      onCreateAddon={createAddon}
                    />
                  ))}
                  <AddLink
                    onClick={() =>
                      setGroups((p) => [
                        ...p,
                        { name: "", isRequired: false, maxSelections: null, choices: [{ name: "", priceNgn: "", linkedItemId: null }] },
                      ])
                    }
                  >
                    Add a group
                  </AddLink>
                </div>
              </Section>
            )}

            <Section title="Prep time" summary={prepMinutes.trim() ? `${prepMinutes} min` : "Your default"} defaultOpen={false}>
              <div className="flex items-center gap-3">
                <input
                  value={prepMinutes}
                  onChange={(e) => setPrepMinutes(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                  placeholder="20"
                  aria-label="Prep time in minutes"
                  className={cn(fieldBase, "w-24 tabular-nums")}
                />
                <span className="text-[15px] text-ink-600">minutes</span>
              </div>
              <p className={hint}>
                Sets when an order is due. An order takes as long as its slowest item. Leave empty to use your default.
              </p>
            </Section>

            {!addonOnly && (
              <Section
                title="Made to order"
                summary={madeToOrder ? noticeLabel(leadHours) : "Off"}
                defaultOpen={madeToOrder}
              >
                <Toggle
                  checked={madeToOrder}
                  onChange={setMadeToOrder}
                  disabled={!schedulingEnabled}
                  title="Needs advance notice"
                  detail="For things like custom cakes. Customers book ahead instead of ordering for now."
                />
                {!schedulingEnabled && (
                  <p className="mt-3 rounded-xl bg-saffron-50 px-3.5 py-2.5 text-sm text-ink-700">
                    Turn on pre-orders in Settings to use this.
                  </p>
                )}
                {schedulingEnabled && madeToOrder && (
                  <div className="mt-4 flex items-center gap-3">
                    <input
                      value={leadHours}
                      onChange={(e) => setLeadHours(e.target.value.replace(/\D/g, ""))}
                      inputMode="numeric"
                      aria-label="Hours of notice"
                      className={cn(fieldBase, "w-24 tabular-nums")}
                    />
                    <span className="text-[15px] text-ink-600">hours’ notice, at least</span>
                  </div>
                )}
              </Section>
            )}

            <Section
              title="Stock"
              summary={trackStock ? `${parseInt(stock, 10) || 0} left` : "Not counted"}
              defaultOpen={trackStock}
            >
              <Toggle
                checked={trackStock}
                onChange={(on) => {
                  setTrackStock(on);
                  // Don't sell it out the moment counting starts.
                  if (on && !stock.trim()) setStock("10");
                }}
                title="Count stock"
                detail="Goes down with every order. At zero it shows as sold out until you add more."
              />
              {trackStock && (
                <div className="mt-4 flex items-center gap-3">
                  <input
                    value={stock}
                    onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))}
                    inputMode="numeric"
                    aria-label="How many you have now"
                    className={cn(fieldBase, "w-24 tabular-nums")}
                  />
                  <span className="text-[15px] text-ink-600">available now</span>
                </div>
              )}
            </Section>

            <Section
              title="On your storefront"
              summary={storefrontBits.length ? storefrontBits.join(" · ") : "Standard"}
              defaultOpen={addonOnly}
            >
              <div className="space-y-4">
                {!addonOnly && (
                  <>
                    <Toggle checked={featured} onChange={setFeatured} title="Featured" detail="Shown first, at the top of your storefront." />
                    <Toggle checked={newBadge} onChange={setNewBadge} title="New tag" detail="Marks this item as new on your storefront." />
                  </>
                )}
                <Toggle
                  checked={addonOnly}
                  onChange={setAddonOnly}
                  title="Only as an add-on"
                  detail="Not sold by itself. Offer it as a choice inside other items, where you set its price."
                />
              </div>
            </Section>
          </div>

          {/* Delete lives here, away from the list. */}
          {item && (
            <div className="mt-8">
              {deleteState === "has-orders" ? (
                <div className="rounded-2xl bg-ink-50 p-4">
                  <p className="text-[15px] font-semibold text-ink-900">This item is on past orders.</p>
                  <p className="mt-1 text-sm text-ink-600">
                    It has to stay so those orders keep their record. Turn it off and customers won’t see it.
                  </p>
                  <button
                    onClick={() => onTurnOff(item)}
                    className="mt-3 h-11 rounded-xl bg-inverse px-4 text-[15px] font-semibold text-on-inverse cursor-pointer"
                  >
                    Turn off instead
                  </button>
                </div>
              ) : confirmDelete ? (
                <div className="rounded-2xl bg-pepper-50 p-4">
                  <p className="text-[15px] font-semibold text-ink-900">Delete {item.name}?</p>
                  <p className="mt-1 text-sm text-ink-600">It comes off your menu for good.</p>
                  {deleteState === "failed" && (
                    <p className="mt-2 text-sm text-pepper-700">Couldn’t delete it. Try again.</p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button
                      onClick={() => void remove()}
                      disabled={deleteState === "deleting"}
                      className="h-11 rounded-xl bg-danger px-4 text-[15px] font-semibold text-on-danger hover:bg-danger-hover disabled:opacity-60 cursor-pointer"
                    >
                      {deleteState === "deleting" ? "Deleting…" : "Delete"}
                    </button>
                    <button
                      onClick={() => {
                        setConfirmDelete(false);
                        setDeleteState("idle");
                      }}
                      className="h-11 rounded-xl px-4 text-[15px] font-semibold text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-surface cursor-pointer"
                    >
                      Keep it
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmDelete(true)}
                  className="text-[15px] font-semibold text-pepper-600 hover:underline underline-offset-4 cursor-pointer"
                >
                  Delete item
                </button>
              )}
            </div>
          )}
        </div>

        <footer className="border-t border-ink-100 bg-elevated px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {error && (
            <p role="alert" className="mb-3 text-[15px] font-medium text-pepper-700">
              {error}
            </p>
          )}
          <button
            onClick={() => void save()}
            disabled={saving}
            className="h-12 w-full rounded-xl bg-brand text-base font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-60 cursor-pointer"
          >
            {saving ? "Saving…" : item ? "Save" : "Add to menu"}
          </button>
        </footer>
      </aside>
    </div>
  );
}

function noticeLabel(hours: string): string {
  const n = parseInt(hours, 10);
  if (!Number.isFinite(n) || n <= 0) return "Set the notice";
  return `${n} ${n === 1 ? "hour’s" : "hours’"} notice`;
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function Section({
  title,
  summary,
  defaultOpen,
  children,
}: {
  title: string;
  summary: string;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 py-4 text-left cursor-pointer"
      >
        <span className="flex-1 text-base font-semibold text-ink-900">{title}</span>
        <span className="truncate text-[15px] text-ink-500">{summary}</span>
        <ChevronDown
          size={18}
          className={cn("flex-shrink-0 text-ink-400 transition-transform duration-200", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open && <div className="pb-5">{children}</div>}
    </section>
  );
}

function Toggle({
  checked,
  onChange,
  title,
  detail,
  disabled,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  title: string;
  detail: string;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex items-start gap-4", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-ink-900">{title}</span>
        <span className="mt-0.5 block text-sm text-ink-500">{detail}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={cn(
          "relative mt-0.5 h-[30px] w-[50px] flex-shrink-0 rounded-full transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2",
          checked ? "bg-brand" : "bg-ink-200",
        )}
      >
        <span
          className={cn(
            "absolute top-[3px] left-[3px] size-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200",
            checked && "translate-x-5",
          )}
        />
      </span>
    </label>
  );
}

function AddLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-10 items-center gap-1.5 text-[15px] font-semibold text-leaf-700 hover:underline underline-offset-4 cursor-pointer"
    >
      <Plus size={16} /> {children}
    </button>
  );
}

function RemoveButton({ label: aria, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={aria}
      className="flex size-10 flex-shrink-0 items-center justify-center rounded-full text-ink-400 hover:bg-ink-100 hover:text-ink-700 disabled:invisible cursor-pointer"
    >
      <X size={16} />
    </button>
  );
}

function ChoiceGroupEditor({
  group,
  addons,
  onChange,
  onRemove,
  onCreateAddon,
}: {
  group: DraftGroup;
  addons: { id: string; name: string }[];
  onChange: (patch: Partial<DraftGroup>) => void;
  onRemove: () => void;
  onCreateAddon: (name: string) => Promise<{ id: string; name: string } | null>;
}) {
  const setChoice = (ci: number, patch: Partial<DraftChoice>) =>
    onChange({ choices: group.choices.map((c, j) => (j === ci ? { ...c, ...patch } : c)) });

  return (
    <div className="rounded-2xl bg-ink-50 p-4">
      <div className="flex items-center gap-2">
        <input
          value={group.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder="Choose your protein"
          aria-label="Question"
          className={cn(field, "flex-1 font-semibold")}
        />
        <RemoveButton label="Remove this group" onClick={onRemove} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px] text-ink-700">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={group.isRequired}
            onChange={(e) => onChange({ isRequired: e.target.checked })}
            className="size-4 accent-[rgb(var(--c-brand))] cursor-pointer"
          />
          Customers must choose
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={group.maxSelections !== null}
            onChange={(e) => onChange({ maxSelections: e.target.checked ? 1 : null })}
            className="size-4 accent-[rgb(var(--c-brand))] cursor-pointer"
          />
          Up to
        </label>
        {group.maxSelections !== null && (
          <span className="-ml-3 flex items-center gap-2">
            <input
              value={group.maxSelections}
              onChange={(e) => onChange({ maxSelections: Math.max(1, parseInt(e.target.value, 10) || 1) })}
              inputMode="numeric"
              aria-label="Most a customer can pick"
              className="h-9 w-14 rounded-lg bg-surface text-center tabular-nums ring-1 ring-inset ring-ink-200 focus:outline-none focus:ring-2 focus:ring-focus"
            />
            {group.maxSelections === 1 ? "pick" : "picks"}
          </span>
        )}
      </div>

      <div className="mt-3 space-y-2">
        {group.choices.map((c, ci) => (
          <div key={ci} className="flex items-center gap-2">
            <ChoiceCombobox
              value={c}
              addons={addons}
              onPick={(a) => setChoice(ci, { linkedItemId: a.id, name: a.name })}
              onCreate={async (n) => {
                const created = await onCreateAddon(n);
                if (created) setChoice(ci, { linkedItemId: created.id, name: created.name });
                return created;
              }}
              onType={(n) => setChoice(ci, { name: n, linkedItemId: null })}
              onClear={() => setChoice(ci, { linkedItemId: null, name: "" })}
            />
            <div className="relative w-28 flex-shrink-0">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-ink-500">+₦</span>
              <input
                value={c.priceNgn}
                onChange={(e) => setChoice(ci, { priceNgn: e.target.value })}
                inputMode="decimal"
                placeholder="0"
                aria-label={`Extra cost for ${c.name || "this choice"}`}
                className="h-11 w-full rounded-xl bg-surface pr-3 pl-9 text-right text-[15px] tabular-nums ring-1 ring-inset ring-ink-200 focus:outline-none focus:ring-2 focus:ring-focus"
              />
            </div>
            <RemoveButton
              label={`Remove ${c.name || "this choice"}`}
              onClick={() => onChange({ choices: group.choices.filter((_, j) => j !== ci) })}
            />
          </div>
        ))}
        <AddLink onClick={() => onChange({ choices: [...group.choices, { name: "", priceNgn: "", linkedItemId: null }] })}>
          Add a choice
        </AddLink>
      </div>
    </div>
  );
}

/**
 * A choice that can link to a reusable add-on: type to find one, pick it (the
 * choice then follows its name and Sold out), or create one on the spot.
 * Typing without picking keeps it as a plain choice.
 */
function ChoiceCombobox({
  value,
  addons,
  onPick,
  onCreate,
  onType,
  onClear,
}: {
  value: DraftChoice;
  addons: { id: string; name: string }[];
  onPick: (addon: { id: string; name: string }) => void;
  onCreate: (name: string) => Promise<{ id: string; name: string } | null>;
  onType: (name: string) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  if (value.linkedItemId) {
    return (
      <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl bg-leaf-50 px-3 ring-1 ring-inset ring-leaf-100">
        <Link2 size={14} className="flex-shrink-0 text-leaf-700" aria-hidden />
        <span className="flex-1 truncate text-[15px] font-medium text-leaf-700">{value.name}</span>
        <button type="button" onClick={onClear} aria-label={`Unlink ${value.name}`} className="text-leaf-700 cursor-pointer">
          <X size={14} />
        </button>
      </div>
    );
  }

  const q = value.name.trim().toLowerCase();
  const matches = addons.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 6);
  const canCreate = q.length > 0 && !addons.some((a) => a.name.toLowerCase() === q);

  return (
    <div ref={ref} className="relative min-w-0 flex-1">
      <div className="flex h-11 items-center gap-2 rounded-xl bg-surface px-3 ring-1 ring-inset ring-ink-200 focus-within:ring-2 focus-within:ring-focus">
        <Search size={14} className="flex-shrink-0 text-ink-400" aria-hidden />
        <input
          value={value.name}
          onChange={(e) => {
            onType(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Chicken"
          aria-label="Choice"
          className="min-w-0 flex-1 bg-transparent text-[15px] focus:outline-none"
        />
      </div>
      {open && (matches.length > 0 || canCreate) && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl bg-elevated shadow-overlay ring-1 ring-ink-100">
          {matches.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                onPick(a);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[15px] text-ink-800 hover:bg-ink-50 cursor-pointer"
            >
              <Link2 size={13} className="flex-shrink-0 text-ink-400" aria-hidden />
              <span className="truncate">{a.name}</span>
            </button>
          ))}
          {canCreate && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const created = await onCreate(value.name);
                setBusy(false);
                if (created) setOpen(false);
              }}
              className="flex w-full items-center gap-2 border-t border-ink-100 px-3 py-2.5 text-left text-[15px] font-medium text-leaf-700 hover:bg-ink-50 disabled:opacity-60 cursor-pointer"
            >
              <Plus size={13} className="flex-shrink-0" aria-hidden />
              <span className="truncate">{busy ? "Creating…" : `Make “${value.name.trim()}” a reusable add-on`}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
