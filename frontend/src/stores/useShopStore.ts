import { create } from "zustand";
import { persist } from "zustand/middleware";
import { CartItem, Product } from "../types";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: "info" | "success" | "error" | "warning";
}

interface ShopState {
  guestCart: CartItem[];
  serverCart: CartItem[];
  compareIds: number[];
  compareCategoryId: number | null;
  favoriteIds: number[];
  darkMode: boolean;
  snowEnabled: boolean;
  snowTouchedByUser: boolean;
  toasts: ToastItem[];
  savedPromoCode: string;
  promoModalOpen: boolean;
  promoAutoFillCode: string | null;

  addGuestCartItem: (product: Product, variantId: number, quantity?: number) => void;
  updateGuestQty: (variantId: number, quantity: number) => void;
  removeGuestItem: (variantId: number) => void;
  clearGuestCart: () => void;
  setServerCart: (items: CartItem[]) => void;

  setFavoriteIds: (ids: number[]) => void;
  toggleFavoriteLocal: (productId: number) => boolean;

  toggleCompare: (product: Product) => { ok: boolean; reason?: "limit" | "category" };
  removeCompare: (productId: number) => void;
  clearCompare: () => void;

  toggleDarkMode: () => void;
  setSnowEnabled: (enabled: boolean) => void;
  toggleSnow: () => void;

  pushToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
  setSavedPromoCode: (code: string) => void;
  setPromoModalOpen: (open: boolean) => void;
  openPromoWithAutoFill: (code: string) => void;
}

const prefersReducedMotion =
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const useShopStore = create<ShopState>()(
  persist(
    (set, get) => ({
      guestCart: [],
      serverCart: [],
      compareIds: [],
      compareCategoryId: null,
      favoriteIds: [],
      darkMode: false,
      snowEnabled: !prefersReducedMotion,
      snowTouchedByUser: false,
      toasts: [],
      savedPromoCode: "",
      promoModalOpen: false,
      promoAutoFillCode: null,

      addGuestCartItem: (product, variantId, quantity = 1) => {
        const variant = product.variants.find((v) => v.id === variantId) || product.variants[0];
        if (!variant) return;
        const current = [...get().guestCart];
        const idx = current.findIndex((i) => i.variant_id === variant.id);
        if (idx >= 0) {
          const nextQty = Math.min(current[idx].quantity + quantity, variant.stock || 99);
          current[idx] = {
            ...current[idx],
            quantity: nextQty,
            line_total: nextQty * variant.price,
          };
        } else {
          current.push({
            product_id: product.id,
            variant_id: variant.id,
            quantity: Math.min(quantity, variant.stock || 99),
            title: product.name,
            slug: product.slug,
            brand: product.brand,
            product_type: product.product_type,
            variant_label: variant.label,
            unit_price: variant.price,
            old_price: variant.old_price,
            stock: variant.stock,
            line_total: variant.price * Math.min(quantity, variant.stock || 99),
            image_url: product.images[0]?.url || null,
          });
        }
        set({ guestCart: current });
      },

      updateGuestQty: (variantId, quantity) => {
        const next = get()
          .guestCart.map((i) =>
            i.variant_id === variantId
              ? { ...i, quantity: Math.max(1, Math.min(quantity, i.stock || 99)), line_total: i.unit_price * Math.max(1, Math.min(quantity, i.stock || 99)) }
              : i
          );
        set({ guestCart: next });
      },

      removeGuestItem: (variantId) => {
        set({ guestCart: get().guestCart.filter((i) => i.variant_id !== variantId) });
      },

      clearGuestCart: () => set({ guestCart: [] }),
      setServerCart: (serverCart) => set({ serverCart }),

      setFavoriteIds: (favoriteIds) => set({ favoriteIds }),
      toggleFavoriteLocal: (productId) => {
        const exists = get().favoriteIds.includes(productId);
        set({
          favoriteIds: exists
            ? get().favoriteIds.filter((id) => id !== productId)
            : [...get().favoriteIds, productId],
        });
        return !exists;
      },

      toggleCompare: (product) => {
        const { compareIds, compareCategoryId } = get();
        if (compareIds.includes(product.id)) {
          const next = compareIds.filter((id) => id !== product.id);
          set({ compareIds: next, compareCategoryId: next.length === 0 ? null : compareCategoryId });
          return { ok: true };
        }
        if (compareIds.length >= 4) {
          return { ok: false, reason: "limit" };
        }
        if (compareCategoryId !== null && compareCategoryId !== product.category_id && compareIds.length > 0) {
          return { ok: false, reason: "category" };
        }
        set({
          compareIds: [...compareIds, product.id],
          compareCategoryId: product.category_id,
        });
        return { ok: true };
      },

      removeCompare: (productId) => {
        const next = get().compareIds.filter((id) => id !== productId);
        set({ compareIds: next, compareCategoryId: next.length === 0 ? null : get().compareCategoryId });
      },
      clearCompare: () => set({ compareIds: [], compareCategoryId: null }),

      toggleDarkMode: () => {
        const next = !get().darkMode;
        if (typeof document !== "undefined") {
          document.documentElement.classList.toggle("dark", next);
        }
        set({ darkMode: next });
      },

      setSnowEnabled: (snowEnabled) => set({ snowEnabled }),
      toggleSnow: () => set({ snowEnabled: !get().snowEnabled, snowTouchedByUser: true }),

      pushToast: (toast) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        set({ toasts: [...get().toasts, { ...toast, id }] });
        setTimeout(() => {
          set({ toasts: get().toasts.filter((t) => t.id !== id) });
        }, 4200);
      },
      dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
      setSavedPromoCode: (code) => set({ savedPromoCode: code.trim().toUpperCase() }),
      setPromoModalOpen: (open) =>
        set((s) => ({
          promoModalOpen: open,
          promoAutoFillCode: open ? s.promoAutoFillCode : null,
        })),
      openPromoWithAutoFill: (code) =>
        set({
          promoModalOpen: true,
          promoAutoFillCode: code.trim().toUpperCase(),
          savedPromoCode: code.trim().toUpperCase(),
        }),
    }),
    {
      name: "kori-marketplace-store-v4",
      partialize: (state) => ({
        guestCart: state.guestCart,
        compareIds: state.compareIds,
        compareCategoryId: state.compareCategoryId,
        favoriteIds: state.favoriteIds,
        darkMode: state.darkMode,
        snowEnabled: state.snowEnabled,
        snowTouchedByUser: state.snowTouchedByUser,
        savedPromoCode: state.savedPromoCode,
      }),
    }
  )
);
