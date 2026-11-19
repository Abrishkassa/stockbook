"use client";

import { useMemo, useState } from "react";
import { Field, fieldInputClass } from "@/components/ui/field";
import { FilterStrip } from "@/components/ui/filter-strip";
import type { ItemListItem } from "@/lib/api/types";
import {
  profitPresetRange,
  type ProfitFilters,
  type ProfitPreset,
} from "@/lib/reports";
import { strings } from "@/lib/strings";

type ProfitFilterStripProps = {
  filters: ProfitFilters;
  items: ItemListItem[];
  today: string;
};

const presetLabels: Record<ProfitPreset, string> = {
  today: strings.reports.profit.today,
  week: strings.reports.profit.thisWeek,
  month: strings.reports.profit.thisMonth,
  custom: strings.reports.profit.custom,
};

const presetOptions: ProfitPreset[] = ["today", "week", "month", "custom"];

export function ProfitFilterStrip({
  filters,
  items,
  today,
}: ProfitFilterStripProps) {
  const [preset, setPreset] = useState<ProfitPreset>(filters.preset);
  const [from, setFrom] = useState(filters.from);
  const [to, setTo] = useState(filters.to);
  const [selected, setSelected] = useState<string[]>(filters.itemIds);
  const [productsOpen, setProductsOpen] = useState(false);
  const [productQuery, setProductQuery] = useState("");

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const visibleProducts = useMemo(() => {
    const needle = productQuery.trim().toLocaleLowerCase();
    if (!needle) return items;
    return items.filter((item) =>
      [item.name, item.sku ?? "", item.baseUnit]
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle),
    );
  }, [items, productQuery]);

  function changePreset(next: ProfitPreset) {
    setPreset(next);
    if (next === "custom") return;
    const range = profitPresetRange(next, today);
    setFrom(range.from);
    setTo(range.to);
  }

  function toggleProduct(itemId: string, checked: boolean) {
    setSelected((current) =>
      checked
        ? Array.from(new Set([...current, itemId]))
        : current.filter((id) => id !== itemId),
    );
  }

  return (
    <>
      <FilterStrip
        action="/reports/profit"
        submitLabel={strings.reports.profit.preview}
        hiddenFields={{ preview: "1", tab: filters.tab }}
        note={strings.reports.profit.previewHint}
        error={filters.error}
      >
        <Field label={strings.reports.profit.period} htmlFor="profit-preset">
          <select
            id="profit-preset"
            name="preset"
            value={preset}
            onChange={(event) =>
              changePreset(event.target.value as ProfitPreset)
            }
            className={`${fieldInputClass} min-h-control-compact`}
          >
            {presetOptions.map((option) => (
              <option key={option} value={option}>
                {presetLabels[option]}
              </option>
            ))}
          </select>
        </Field>

        <Field label={strings.reports.profit.from} htmlFor="profit-from">
          <input
            id="profit-from"
            name="from"
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPreset("custom");
            }}
            className={`${fieldInputClass} min-h-control-compact`}
          />
        </Field>

        <Field label={strings.reports.profit.to} htmlFor="profit-to">
          <input
            id="profit-to"
            name="to"
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPreset("custom");
            }}
            className={`${fieldInputClass} min-h-control-compact`}
          />
        </Field>

        <Field label={strings.reports.profit.groupBy} htmlFor="profit-group">
          <select
            id="profit-group"
            name="groupBy"
            defaultValue={filters.groupBy}
            className={`${fieldInputClass} min-h-control-compact`}
          >
            <option value="day">{strings.reports.profit.groupDay}</option>
            <option value="week">{strings.reports.profit.groupWeek}</option>
            <option value="month">{strings.reports.profit.groupMonth}</option>
          </select>
        </Field>

        <Field
          label={strings.reports.profit.products}
          htmlFor="profit-products"
        >
          <button
            id="profit-products"
            type="button"
            onClick={() => setProductsOpen(true)}
            className={`${fieldInputClass} flex min-h-control-compact items-center justify-between gap-2 text-left`}
          >
            <span className="truncate">
              {selected.length === 0
                ? strings.reports.profit.allProducts
                : strings.reports.profit.selectedProducts(selected.length)}
            </span>
            <span aria-hidden="true" className="shrink-0 text-muted">
              ▾
            </span>
          </button>
          {selected.map((itemId) => (
            <input key={itemId} type="hidden" name="itemIds" value={itemId} />
          ))}
        </Field>
      </FilterStrip>

      {productsOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-3 print:hidden"
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={strings.reports.profit.products}
            className="flex max-h-[80dvh] w-full max-w-md flex-col rounded-card border border-line bg-card p-3 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-card-title font-bold text-ink">
                {strings.reports.profit.products}
              </h2>
              <button
                type="button"
                onClick={() => setProductsOpen(false)}
                className="min-h-control-compact rounded-control border border-line px-2 text-small font-semibold text-muted"
              >
                {strings.reports.profit.preview}
              </button>
            </div>

            <input
              type="search"
              value={productQuery}
              onChange={(event) => setProductQuery(event.target.value)}
              placeholder={strings.reports.profit.searchProducts}
              aria-label={strings.reports.profit.searchProducts}
              className={`${fieldInputClass} mt-2 min-h-control-compact`}
            />

            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-small font-semibold text-muted">
                {selected.length === 0
                  ? strings.reports.profit.allProducts
                  : strings.reports.profit.selectedProducts(selected.length)}
              </p>
              <button
                type="button"
                onClick={() => setSelected([])}
                className="min-h-control-compact rounded-control px-2 text-small font-semibold text-primary hover:bg-page"
              >
                {strings.reports.profit.allProducts}
              </button>
            </div>

            <ul className="no-scrollbar mt-1 min-h-0 flex-1 overflow-y-auto">
              {visibleProducts.length === 0 ? (
                <li className="py-3 text-small text-muted">
                  {strings.reports.profit.noProducts}
                </li>
              ) : (
                visibleProducts.map((item) => (
                  <li key={item.id}>
                    <label className="flex min-h-control-compact items-center gap-2 border-b border-row py-1 text-small text-ink">
                      <input
                        type="checkbox"
                        checked={selectedSet.has(item.id)}
                        onChange={(event) =>
                          toggleProduct(item.id, event.target.checked)
                        }
                        className="size-4 shrink-0 accent-primary"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {item.name}
                      </span>
                      {item.sku ? (
                        <span className="shrink-0 text-small text-muted">
                          {item.sku}
                        </span>
                      ) : null}
                    </label>
                  </li>
                ))
              )}
            </ul>

            <button
              type="button"
              onClick={() => setProductsOpen(false)}
              className="mt-2 flex min-h-save w-full items-center justify-center rounded-control bg-primary px-3 text-small font-bold text-white"
            >
              {strings.reports.profit.preview}
            </button>
          </section>
        </div>
      ) : null}
    </>
  );
}
