"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { MarketplaceFilterFields } from "@/components/marketplace/marketplace-filter-fields";
import type { MarketplaceFilters } from "@/lib/marketplace";
import { countActiveMarketplaceFacets } from "@/lib/marketplace/filter-helpers";
import { modalScrim } from "@/lib/ui-surfaces";
import { cn } from "@/lib/utils";

const DRAWER_MS = 280;

type MarketplaceFiltersMobileDrawerProps = {
  open: boolean;
  onClose: () => void;
  filters: MarketplaceFilters;
  onFiltersChange: (patch: Partial<MarketplaceFilters>) => void;
  onResetFilters: () => void;
};

export function MarketplaceFiltersMobileDrawer({
  open,
  onClose,
  filters,
  onFiltersChange,
  onResetFilters,
}: MarketplaceFiltersMobileDrawerProps) {
  const [mounted, setMounted] = useState(false);
  const [layer, setLayer] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (open) {
      setLayer(true);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const timer = window.setTimeout(() => setLayer(false), DRAWER_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!layer) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [layer]);

  useEffect(() => {
    if (!layer) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layer, onClose]);

  if (!mounted || !layer) return null;

  const activeFacetCount = countActiveMarketplaceFacets(filters);

  return createPortal(
    <>
      <button
        type="button"
        tabIndex={-1}
        className={cn(
          "fixed inset-0 z-[199] transition-opacity duration-300 ease-out",
          modalScrim,
          visible ? "opacity-100" : "opacity-0",
        )}
        aria-label="Zavřít filtry"
        onClick={onClose}
      />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-[200] flex w-[min(100vw,22rem)] flex-col border-r border-white/[0.09] bg-panel transition-transform duration-300 ease-out will-change-transform",
          visible ? "translate-x-0" : "-translate-x-full",
        )}
        role="dialog"
        aria-modal
        aria-labelledby="marketplace-filters-drawer-title"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5">
          <div className="min-w-0">
            <h2
              id="marketplace-filters-drawer-title"
              className="font-display text-base font-semibold text-white"
            >
              Filtry
            </h2>
            {activeFacetCount > 0 ? (
              <p className="mt-0.5 text-xs text-mist">
                {activeFacetCount} aktivní
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-white"
            aria-label="Zavřít"
            onClick={onClose}
          >
            <X className="size-4" strokeWidth={2} aria-hidden />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain px-4 py-4">
          <MarketplaceFilterFields
            filters={filters}
            onFiltersChange={onFiltersChange}
            onResetFilters={onResetFilters}
            layout="stack"
          />
        </div>

        <footer className="shrink-0 border-t border-white/[0.08] p-4">
          <button
            type="button"
            className="w-full rounded-lg border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/[0.08]"
            onClick={onClose}
          >
            Hotovo
          </button>
        </footer>
      </aside>
    </>,
    document.body,
  );
}
