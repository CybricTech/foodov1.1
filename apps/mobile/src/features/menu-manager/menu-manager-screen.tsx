/**
 * Owner Menu Manager — RN port of the web `MenuManagerClient` (full CRUD).
 *
 * Parity with web (read components/dashboard/menu-manager-client.tsx for the
 * canonical behaviour). All reads/writes go through the authed `getSupabase()`
 * client directly (RLS), the SAME four tables the web client uses:
 *   - menu_categories            (create / rename / reorder / delete)
 *   - menu_items                 (create / edit / delete / availability / featured)
 *   - menu_item_options          (option groups + the "size" group)
 *   - menu_item_option_choices   (choices, each with a kobo price modifier)
 *
 * Ported behaviours:
 *   - Initial load: same two queries as the web menu page (categories ordered by
 *     display_order; items + nested options/choices, ordered by display_order).
 *   - Category pills filter the item list (mirrors web mobile layout).
 *   - Per-item availability toggle → menu_items.is_available (optimistic).
 *   - Delete item / category with confirm; category delete is blocked while it
 *     still has items (same guard + message as web).
 *   - Featured reorder: normalize featured_order to index and persist every row
 *     (same algorithm as web `moveFeatured`).
 *   - Category reorder up/down: persist display_order for all categories.
 *   - Add / edit item and add / rename category via sheets.
 *
 * Out of scope for this run (kept on web only): CSV import/export. Money is
 * always rendered via `formatKobo` from @foodo/utils.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";

import { formatKobo, normalizeSchedulingSettings } from "@foodo/utils";
import type { MenuCategory, MenuItemWithOptions } from "@foodo/database";

import { router } from "expo-router";

import { getSupabase } from "../../lib/supabase";
import { useTheme, type AppTheme } from "../../theme";
import { sizedImageUrl } from "../../lib/images";
import { LoadError } from "../../components/load-error";
import { ScreenHeader } from "../../components/screen-header";
import { ItemFormModal } from "./item-form-modal";
import { AddCategoryModal } from "./add-category-modal";
import { RenameCategoryModal } from "./rename-category-modal";

interface MenuManagerScreenProps {
  restaurantId: string;
}

/** The pill for dishes that aren't in any category. */
const NO_CATEGORY = "none";

export function MenuManagerScreen({ restaurantId }: MenuManagerScreenProps) {
  const theme = useTheme();
  const styles = stylesFor(theme);
  const supabase = getSupabase();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItemWithOptions[]>([]);
  // Gates the Made to Order toggle in the item form — it reuses the whole
  // scheduled-order pipeline, so it's meaningless without pre-orders enabled.
  const [schedulingEnabled, setSchedulingEnabled] = useState(false);

  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [manageCategories, setManageCategories] = useState(false);
  const [reorderBusy, setReorderBusy] = useState(false);

  // Modals
  const [showAddItem, setShowAddItem] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItemWithOptions | null>(null);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [renamingCategory, setRenamingCategory] = useState<MenuCategory | null>(null);

  // ── Initial load (same queries as the web menu page) ─────────────────────────
  const load = useCallback(async () => {
    if (!supabase) {
      setLoadError("App is not configured.");
      setLoading(false);
      return;
    }
    setLoadError(null);
    const [{ data: cats, error: catErr }, { data: its, error: itemErr }, { data: restaurantRow }] =
      await Promise.all([
        supabase
          .from("menu_categories")
          .select("*")
          .eq("restaurant_id", restaurantId)
          .order("display_order", { ascending: true }),
        supabase
          .from("menu_items")
          .select("*, options:menu_item_options(*, choices:menu_item_option_choices(*))")
          .eq("restaurant_id", restaurantId)
          .order("display_order", { ascending: true }),
        supabase
          .from("restaurants")
          .select("scheduling_settings")
          .eq("id", restaurantId)
          .single() as unknown as Promise<{ data: Record<string, unknown> | null }>,
      ]);
    if (catErr || itemErr) {
      setLoadError("failed");
      setLoading(false);
      return;
    }
    const loadedCats = (cats ?? []) as MenuCategory[];
    setCategories(loadedCats);
    setItems((its as unknown as MenuItemWithOptions[]) ?? []);
    setSchedulingEnabled(
      normalizeSchedulingSettings(restaurantRow?.["scheduling_settings"]).enabled
    );
    setActiveCategory((prev) => prev ?? loadedCats[0]?.id ?? NO_CATEGORY);
    setLoading(false);
  }, [restaurantId, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  const tellFailed = (what: string) =>
    Alert.alert(`We couldn’t ${what}`, "Check your connection and try again.");

  /** Save a new order for a list. Puts the old one back if any part fails. */
  async function saveOrder(updates: Array<PromiseLike<{ error: unknown }>>, undo: () => void) {
    const results = await Promise.all(updates);
    if (results.some((r) => r.error)) {
      undo();
      tellFailed("save that order");
    }
    setReorderBusy(false);
  }

  // ── Featured items, ordered for the storefront carousel (web parity) ─────────
  const featuredItems = useMemo(
    () =>
      items
        .filter((i) => i.is_featured)
        .sort(
          (a, b) =>
            a.featured_order - b.featured_order ||
            Date.parse(b.created_at) - Date.parse(a.created_at)
        ),
    [items]
  );

  async function moveFeatured(itemId: string, direction: "up" | "down") {
    if (reorderBusy || !supabase) return;
    const ordered = [...featuredItems];
    const idx = ordered.findIndex((i) => i.id === itemId);
    const swapWith = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapWith < 0 || swapWith >= ordered.length) return;
    [ordered[idx], ordered[swapWith]] = [ordered[swapWith], ordered[idx]];

    setReorderBusy(true);
    const orderMap = new Map(ordered.map((it, i) => [it.id, i]));
    setItems((prev) =>
      prev.map((it) =>
        orderMap.has(it.id) ? { ...it, featured_order: orderMap.get(it.id)! } : it
      )
    );
    const before = items;
    await saveOrder(
      ordered.map((it, i) =>
        supabase.from("menu_items").update({ featured_order: i }).eq("id", it.id)
      ),
      () => setItems(before)
    );
  }

  // ── Item availability toggle (optimistic + revert, like web frontline) ───────
  const toggleAvailable = useCallback(
    async (itemId: string, current: boolean) => {
      if (!supabase) return;
      setItems((prev) =>
        prev.map((i) => (i.id === itemId ? { ...i, is_available: !current } : i))
      );
      const { error } = await supabase
        .from("menu_items")
        .update({ is_available: !current })
        .eq("id", itemId);
      if (error) {
        setItems((prev) =>
          prev.map((i) => (i.id === itemId ? { ...i, is_available: current } : i))
        );
        tellFailed("update that dish");
      }
    },
    [supabase]
  );

  // ── Quick stock adjustment for inventory-tracked items (091, web parity) ─────
  async function adjustStock(itemId: string, delta: number) {
    if (!supabase) return;
    const item = items.find((i) => i.id === itemId);
    if (!item || !item.track_inventory) return;
    const next = Math.max(0, (item.stock_quantity ?? 0) + delta);
    setItems((prev) =>
      prev.map((i) => (i.id === itemId ? { ...i, stock_quantity: next } : i))
    );
    const { error } = await supabase
      .from("menu_items")
      .update({ stock_quantity: next })
      .eq("id", itemId);
    if (error) {
      setItems((prev) =>
        prev.map((i) =>
          i.id === itemId ? { ...i, stock_quantity: item.stock_quantity } : i
        )
      );
      tellFailed("update the stock");
    }
  }

  function deleteItem(itemId: string) {
    const item = items.find((i) => i.id === itemId);
    const name = item?.name ?? "this dish";
    Alert.alert(`Delete ${name}?`, "It comes off your menu for good.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          if (!supabase) return;
          const { error } = await supabase.from("menu_items").delete().eq("id", itemId);
          if (error?.code === "23503") {
            // Past orders still point at it, so it can only be hidden.
            Alert.alert(
              `${name} can’t be deleted`,
              "It’s part of past orders. You can take it off your menu instead.",
              item?.is_available
                ? [
                    { text: "Not now", style: "cancel" },
                    { text: "Turn it off", onPress: () => void toggleAvailable(itemId, true) },
                  ]
                : [{ text: "OK" }]
            );
            return;
          }
          if (error) return tellFailed("delete that dish");
          setItems((prev) => prev.filter((i) => i.id !== itemId));
        },
      },
    ]);
  }

  // ── Category mutations (web parity) ──────────────────────────────────────────
  async function renameCategory(catId: string, newName: string) {
    const trimmed = newName.trim();
    const current = categories.find((c) => c.id === catId);
    setRenamingCategory(null);
    if (!trimmed || trimmed === current?.name || !supabase) return;
    setCategories((prev) =>
      prev.map((c) => (c.id === catId ? { ...c, name: trimmed } : c))
    );
    const { error } = await supabase
      .from("menu_categories")
      .update({ name: trimmed })
      .eq("id", catId);
    if (error) {
      setCategories((prev) =>
        prev.map((c) => (c.id === catId ? { ...c, name: current?.name ?? c.name } : c))
      );
      Alert.alert("We couldn’t rename that", "Check your connection and try again.");
    }
  }

  function deleteCategory(catId: string) {
    const hasItems = items.some((i) => i.category_id === catId);
    if (hasItems) {
      Alert.alert("This category still has dishes", "Move or delete them first.");
      return;
    }
    Alert.alert("Delete this category?", "It comes off your menu for good.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          if (!supabase) return;
          const { error } = await supabase.from("menu_categories").delete().eq("id", catId);
          if (error) return tellFailed("delete that category");
          setCategories((prev) => prev.filter((c) => c.id !== catId));
          if (activeCategory === catId) {
            setActiveCategory(categories.find((c) => c.id !== catId)?.id ?? null);
          }
        },
      },
    ]);
  }

  async function moveCategory(catId: string, direction: "up" | "down") {
    if (reorderBusy || !supabase) return;
    const ordered = [...categories];
    const idx = ordered.findIndex((c) => c.id === catId);
    const swapWith = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapWith < 0 || swapWith >= ordered.length) return;
    [ordered[idx], ordered[swapWith]] = [ordered[swapWith], ordered[idx]];

    setReorderBusy(true);
    const reindexed = ordered.map((c, i) => ({ ...c, display_order: i }));
    setCategories(reindexed);
    const before = categories;
    await saveOrder(
      reindexed.map((c) =>
        supabase.from("menu_categories").update({ display_order: c.display_order }).eq("id", c.id)
      ),
      () => setCategories(before)
    );
  }

  const categoryItems = useMemo(
    () =>
      activeCategory === NO_CATEGORY
        ? items.filter((i) => !i.category_id)
        : items.filter((i) => i.category_id === activeCategory),
    [items, activeCategory]
  );

  // Add-on items + their reserved category, fed to the item form so option
  // choices can link to (or create) reusable add-ons — same as web.
  const addonCategory = categories.find((c) => c.is_addon_group) ?? null;
  const addonItems = useMemo(
    () => items.filter((i) => i.is_addon_only).map((i) => ({ id: i.id, name: i.name })),
    [items]
  );

  // ── Item save handler shared by add/edit ─────────────────────────────────────
  function handleItemSaved(saved: MenuItemWithOptions) {
    setItems((prev) =>
      editingItem
        ? prev.map((i) => (i.id === saved.id ? saved : i))
        : [...prev, saved]
    );
    setShowAddItem(false);
    setEditingItem(null);
  }

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={theme.colors.leaf[700]} size="large" />
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.canvas }}>
        <ScreenHeader title="Menu" onBack={() => router.back()} />
        <LoadError
          what="your menu"
          onRetry={() => {
            setLoading(true);
            void load();
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.canvas }}>
      <ScreenHeader
        title="Menu"
        subtitle={`${items.length} item${items.length !== 1 ? "s" : ""} · ${categories.length} categor${categories.length !== 1 ? "ies" : "y"}`}
        onBack={() => router.back()}
        right={
          <Pressable onPress={() => setShowAddItem(true)} style={styles.addItemBtn}>
            <Text style={styles.addItemText}>＋ Add item</Text>
          </Pressable>
        }
      />

      <FlatList
        data={categoryItems}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ paddingBottom: 32 }}
        ListHeaderComponent={
          <View>
            {/* Featured order */}
            {featuredItems.length >= 2 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Featured order</Text>
                <Text style={styles.sectionSub}>
                  The order customers see them in.
                </Text>
                <View style={{ gap: 8, marginTop: 10 }}>
                  {featuredItems.map((item, idx) => (
                    <View key={item.id} style={styles.featuredRow}>
                      <Text style={styles.featuredIdx}>{idx + 1}</Text>
                      <Thumb url={item.image_url} available />
                      <Text style={styles.featuredName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Pressable
                        onPress={() => moveFeatured(item.id, "up")}
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${item.name} up`}
                        disabled={idx === 0 || reorderBusy}
                        hitSlop={6}
                        style={[styles.moveBtn, (idx === 0 || reorderBusy) && { opacity: 0.3 }]}
                      >
                        <Text style={styles.moveArrow}>▲</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => moveFeatured(item.id, "down")}
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${item.name} down`}
                        disabled={idx === featuredItems.length - 1 || reorderBusy}
                        hitSlop={6}
                        style={[
                          styles.moveBtn,
                          (idx === featuredItems.length - 1 || reorderBusy) && { opacity: 0.3 },
                        ]}
                      >
                        <Text style={styles.moveArrow}>▼</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Category pills + manage toggle */}
            <View style={styles.categoryBar}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={styles.smallCaps}>Categories</Text>
                {categories.length > 0 && (
                  <Pressable onPress={() => setManageCategories((m) => !m)} hitSlop={6}>
                    <Text style={styles.manageLink}>
                      {manageCategories ? "Done" : "Manage"}
                    </Text>
                  </Pressable>
                )}
              </View>

              {manageCategories ? (
                <View style={{ gap: 8, marginTop: 10 }}>
                  {categories.map((cat, idx) => {
                    const count = items.filter((i) => i.category_id === cat.id).length;
                    return (
                      <View key={cat.id} style={styles.manageRow}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.manageName} numberOfLines={1}>
                            {cat.name}
                          </Text>
                          <Text style={styles.manageCount}>
                            {count} item{count !== 1 ? "s" : ""}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => moveCategory(cat.id, "up")}
                          accessibilityRole="button"
                          accessibilityLabel={`Move ${cat.name} up`}
                          disabled={idx === 0 || reorderBusy}
                          hitSlop={6}
                          style={[styles.moveBtn, (idx === 0 || reorderBusy) && { opacity: 0.3 }]}
                        >
                          <Text style={styles.moveArrow}>▲</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => moveCategory(cat.id, "down")}
                          accessibilityRole="button"
                          accessibilityLabel={`Move ${cat.name} down`}
                          disabled={idx === categories.length - 1 || reorderBusy}
                          hitSlop={6}
                          style={[
                            styles.moveBtn,
                            (idx === categories.length - 1 || reorderBusy) && { opacity: 0.3 },
                          ]}
                        >
                          <Text style={styles.moveArrow}>▼</Text>
                        </Pressable>
                        <Pressable onPress={() => setRenamingCategory(cat)} accessibilityRole="button" accessibilityLabel={`Rename ${cat.name}`} hitSlop={6} style={styles.moveBtn}>
                          <Text style={styles.editGlyph}>✎</Text>
                        </Pressable>
                        <Pressable onPress={() => deleteCategory(cat.id)} accessibilityRole="button" accessibilityLabel={`Delete ${cat.name}`} hitSlop={6} style={styles.moveBtn}>
                          <Text style={styles.deleteGlyph}>🗑</Text>
                        </Pressable>
                      </View>
                    );
                  })}
                  <Pressable onPress={() => setShowAddCategory(true)} style={styles.addCatRow}>
                    <Text style={styles.addCatText}>＋ Add category</Text>
                  </Pressable>
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, marginTop: 10 }}
                >
                  {categories.map((cat) => {
                    const active = activeCategory === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setActiveCategory(cat.id)}
                        style={[styles.pill, active ? styles.pillActive : styles.pillIdle]}
                      >
                        <Text style={active ? styles.pillActiveText : styles.pillIdleText}>
                          {cat.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                  {/* Dishes with no category would otherwise be impossible to find. */}
                  {items.some((i) => !i.category_id) && (
                    <Pressable
                      onPress={() => setActiveCategory(NO_CATEGORY)}
                      style={[styles.pill, activeCategory === NO_CATEGORY ? styles.pillActive : styles.pillIdle]}
                    >
                      <Text style={activeCategory === NO_CATEGORY ? styles.pillActiveText : styles.pillIdleText}>
                        No category
                      </Text>
                    </Pressable>
                  )}
                  <Pressable onPress={() => setShowAddCategory(true)} style={styles.pillAdd}>
                    <Text style={styles.pillAddText}>＋ Category</Text>
                  </Pressable>
                </ScrollView>
              )}
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No items yet</Text>
            <Text style={styles.emptySub}>Add your first item to this category</Text>
            <Pressable onPress={() => setShowAddItem(true)} style={styles.emptyBtn}>
              <Text style={styles.emptyBtnText}>＋ Add item</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.itemRow}>
            <Thumb url={item.image_url} available={item.is_available} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.itemName,
                    !item.is_available && { color: theme.colors.ink[400] },
                  ]}
                >
                  {item.name}
                </Text>
                {item.is_featured && <Text style={{ fontSize: 12, color: theme.colors.accent }}>★</Text>}
                {!item.is_available && (
                  <View style={styles.offBadge}>
                    <Text style={styles.offBadgeText}>Off</Text>
                  </View>
                )}
                {item.is_addon_only && (
                  <View style={[styles.offBadge, { backgroundColor: theme.colors.leaf[100] }]}>
                    <Text style={[styles.offBadgeText, { color: theme.colors.leaf[900] }]}>Add-on</Text>
                  </View>
                )}
              </View>
              <Text style={styles.itemPrice}>
                {item.is_addon_only
                  ? "Add-on only"
                  : item.price_kobo === 0
                  ? "Multiple sizes"
                  : formatKobo(item.price_kobo)}
              </Text>
              {/* Stock control — only for inventory-tracked items (091). */}
              {item.track_inventory && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
                  <Pressable
                    onPress={() => adjustStock(item.id, -1)}
                    disabled={(item.stock_quantity ?? 0) <= 0}
                    hitSlop={4}
                    style={[
                      styles.stockBtn,
                      (item.stock_quantity ?? 0) <= 0 && { opacity: 0.4 },
                    ]}
                  >
                    <Text style={styles.stockBtnText}>−</Text>
                  </Pressable>
                  <View
                    style={[
                      styles.stockBadge,
                      (item.stock_quantity ?? 0) === 0 && styles.stockBadgeOut,
                    ]}
                  >
                    <Text
                      style={[
                        styles.stockBadgeText,
                        (item.stock_quantity ?? 0) === 0 && styles.stockBadgeOutText,
                      ]}
                    >
                      {(item.stock_quantity ?? 0) === 0
                        ? "Sold out"
                        : `${item.stock_quantity} in stock`}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => adjustStock(item.id, 1)}
                    hitSlop={4}
                    style={styles.stockBtn}
                  >
                    <Text style={styles.stockBtnText}>＋</Text>
                  </Pressable>
                </View>
              )}
            </View>
            <Switch
              value={item.is_available}
              onValueChange={() => toggleAvailable(item.id, item.is_available)}
              trackColor={{ false: theme.colors.ink[200], true: theme.colors.brand }}
              thumbColor={theme.colors.white}
            />
            <Pressable onPress={() => setEditingItem(item)} hitSlop={6} style={styles.moveBtn}>
              <Text style={styles.editGlyph}>✎</Text>
            </Pressable>
            <Pressable onPress={() => deleteItem(item.id)} hitSlop={6} style={styles.moveBtn}>
              <Text style={styles.deleteGlyph}>🗑</Text>
            </Pressable>
          </View>
        )}
      />

      {/* Modals */}
      {(showAddItem || editingItem) && supabase && (
        <ItemFormModal
          supabase={supabase}
          restaurantId={restaurantId}
          categories={categories}
          item={editingItem}
          defaultCategoryId={activeCategory === NO_CATEGORY ? null : activeCategory}
          schedulingEnabled={schedulingEnabled}
          addons={addonItems}
          addonCategory={addonCategory}
          onClose={() => {
            setShowAddItem(false);
            setEditingItem(null);
          }}
          onSave={handleItemSaved}
          onAddonCreated={(created) => setItems((prev) => [...prev, created])}
          onCategoryCreated={(cat) => setCategories((prev) => [...prev, cat])}
        />
      )}

      {showAddCategory && supabase && (
        <AddCategoryModal
          supabase={supabase}
          restaurantId={restaurantId}
          nextOrder={categories.length}
          onClose={() => setShowAddCategory(false)}
          onSave={(newCat) => {
            setCategories((prev) => [...prev, newCat]);
            setActiveCategory(newCat.id);
            setShowAddCategory(false);
          }}
        />
      )}

      {renamingCategory && (
        <RenameCategoryModal
          initialName={renamingCategory.name}
          onClose={() => setRenamingCategory(null)}
          onSubmit={(newName) => renameCategory(renamingCategory.id, newName)}
        />
      )}
    </View>
  );
}

function Thumb({ url, available }: { url: string | null; available: boolean }) {
  const theme = useTheme();
  const styles = stylesFor(theme);
  if (url) {
    return (
      <Image
        // Thumbnail-sized transform, not the stored original (up to 1600px).
        source={{ uri: sizedImageUrl(url, 48, 48) }}
        style={{ width: 48, height: 48, borderRadius: 12, opacity: available ? 1 : 0.5 }}
        resizeMode="cover"
      />
    );
  }
  return (
    <View style={styles.thumbPlaceholder}>
      <Text style={{ fontSize: 18 }}>🍽️</Text>
    </View>
  );
}

const stylesFor = (theme: AppTheme) => ({
  addItemBtn: {
    backgroundColor: theme.colors.brand,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  addItemText: { fontSize: 13, fontWeight: "700" as const, color: theme.colors.white },
  section: {
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.ink[100],
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  sectionTitle: { fontSize: 14, fontWeight: "800" as const, color: theme.colors.ink[900] },
  sectionSub: { fontSize: 12, color: theme.colors.ink[400], marginTop: 2 },
  featuredRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderWidth: 1,
    borderColor: theme.colors.ink[100],
    borderRadius: 12,
    padding: 8,
  },
  featuredIdx: {
    width: 16,
    textAlign: "center" as const,
    fontSize: 12,
    fontWeight: "800" as const,
    color: theme.colors.ink[400],
  },
  featuredName: { flex: 1, fontSize: 14, fontWeight: "500" as const, color: theme.colors.ink[900] },
  categoryBar: {
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.ink[100],
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  smallCaps: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: theme.colors.ink[400],
    textTransform: "uppercase" as const,
    letterSpacing: 1,
  },
  manageLink: { fontSize: 13, fontWeight: "700" as const, color: theme.colors.leaf[700] },
  manageRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    borderWidth: 1,
    borderColor: theme.colors.ink[100],
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  manageName: { fontSize: 14, fontWeight: "600" as const, color: theme.colors.ink[900] },
  manageCount: { fontSize: 12, color: theme.colors.ink[400], marginTop: 1 },
  addCatRow: {
    paddingVertical: 12,
    alignItems: "center" as const,
    borderWidth: 1,
    borderStyle: "dashed" as const,
    borderColor: theme.colors.ink[200],
    borderRadius: 12,
  },
  addCatText: { fontSize: 13, fontWeight: "600" as const, color: theme.colors.leaf[700] },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  pillActive: { backgroundColor: theme.colors.brand },
  pillIdle: { backgroundColor: theme.colors.ink[100] },
  pillActiveText: { fontSize: 13, fontWeight: "700" as const, color: theme.colors.white },
  pillIdleText: { fontSize: 13, fontWeight: "700" as const, color: theme.colors.ink[500] },
  pillAdd: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "dashed" as const,
    borderColor: theme.colors.ink[200],
  },
  pillAddText: { fontSize: 13, fontWeight: "600" as const, color: theme.colors.ink[400] },
  itemRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.ink[50],
  },
  itemName: { fontSize: 14, fontWeight: "700" as const, color: theme.colors.ink[900], flexShrink: 1 },
  itemPrice: { fontSize: 12, color: theme.colors.ink[500], marginTop: 2, fontWeight: "500" as const },
  stockBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: theme.colors.ink[100],
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  stockBtnText: { fontSize: 12, fontWeight: "700" as const, color: theme.colors.ink[500] },
  stockBadge: {
    backgroundColor: theme.colors.ink[100],
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  stockBadgeOut: { backgroundColor: theme.colors.pepper[100] },
  stockBadgeText: { fontSize: 11, fontWeight: "700" as const, color: theme.colors.ink[500] },
  stockBadgeOutText: { color: theme.colors.pepper[700] },
  offBadge: {
    backgroundColor: theme.colors.ink[100],
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  offBadgeText: { fontSize: 10, fontWeight: "700" as const, color: theme.colors.ink[400] },
  thumbPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: theme.colors.ink[100],
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  moveBtn: {
    width: 32,
    height: 32,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  moveArrow: { fontSize: 13, color: theme.colors.ink[500] },
  editGlyph: { fontSize: 15, color: theme.colors.ink[500] },
  deleteGlyph: { fontSize: 14 },
  empty: { alignItems: "center" as const, paddingVertical: 56, gap: 8 },
  emptyTitle: { fontSize: 14, fontWeight: "700" as const, color: theme.colors.ink[500] },
  emptySub: { fontSize: 12, color: theme.colors.ink[400] },
  emptyBtn: {
    marginTop: 8,
    backgroundColor: theme.colors.brand,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyBtnText: { fontSize: 13, fontWeight: "700" as const, color: theme.colors.white },
});
