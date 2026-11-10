"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { Pagination } from "@/components/ui/pagination";
import type { ItemListItem, LastPrice } from "@/lib/api/types";
import { formatQuantity } from "@/lib/quantity";
import { lastPriceForItem, type SaleLineValues } from "@/lib/sale";
import {
  DEFAULT_PAGE_SIZE,
  MOBILE_PAGE_SIZE,
  atMaxQuantity,
  clampPage,
  filterProducts,
  lastPriceLabel,
  pageCount,
  pageSizeForHeight,
} from "@/lib/sale-picker";
import { strings } from "@/lib/strings";

type ProductPickerProps = {
  items: ItemListItem[];
  lastPrices: LastPrice[];
  cartLines: SaleLineValues[];
  query: string;
  inStockOnly: boolean;
  page: number;
  onAdd: (item: ItemListItem) => void;
  onPageChange: (page: number) => void;
};

const addButtonClass =
  "inline-flex h-touch min-h-touch shrink-0 items-center justify-center whitespace-nowrap rounded-control border px-2 text-small font-bold transition-colors xl:h-add xl:min-h-add";

function statusFor(item: ItemListItem): "out" | "low" | null {
  if (item.balance <= 0) return "out";
  return item.isLow ? "low" : null;
}

function AddButton({
  item,
  line,
  atMax,
  onAdd,
}: {
  item: ItemListItem;
  line: SaleLineValues | undefined;
  atMax: boolean;
  onAdd: (item: ItemListItem) => void;
}) {
  const outOfStock = item.balance <= 0;
  const inCart = line !== undefined;
  const quantity = line?.quantity.trim() ?? "";
  const label = outOfStock
    ? strings.sale.picker.out
    : inCart
      ? strings.sale.picker.inCart(quantity || "0")
      : strings.sale.picker.add;
  const disabled = outOfStock || (inCart && atMax);

  return (
    <button
      type="button"
      aria-label={
        inCart
          ? strings.sale.picker.addAnother(item.name)
          : strings.sale.picker.addToCart(item.name)
      }
      disabled={disabled}
      title={disabled ? strings.sale.picker.noMoreInStock : undefined}
      onClick={() => onAdd(item)}
      className={`${addButtonClass} ${
        disabled
          ? "cursor-not-allowed border-line bg-page text-muted"
          : inCart
            ? "border-primary/30 bg-primary-tint text-primary hover:border-primary/60"
            : "border-primary/40 bg-card text-primary hover:bg-primary-tint"
      }`}
    >
      {label}
    </button>
  );
}

function StockStatus({ item }: { item: ItemListItem }) {
  const status = statusFor(item);
  if (!status) return null;

  return (
    <StatusPill tone={status === "out" ? "danger" : "warning"}>
      {status === "out" ? strings.sale.picker.out : strings.sale.picker.low}
    </StatusPill>
  );
}

function EmptyProducts({ hasItems }: { hasItems: boolean }) {
  return (
    <div className="px-4 py-8 text-center">
      <p className="text-body font-semibold text-ink">
        {hasItems ? strings.sale.picker.empty : strings.sale.picker.noItems}
      </p>
      {hasItems ? (
        <p className="mt-1 text-small text-muted">
          {strings.sale.picker.emptyHint}
        </p>
      ) : null}
    </div>
  );
}

export function ProductPicker({
  items,
  lastPrices,
  cartLines,
  query,
  inStockOnly,
  page,
  onAdd,
  onPageChange,
}: ProductPickerProps) {
  const [desktopPageSize, setDesktopPageSize] =
    useState(DEFAULT_PAGE_SIZE);
  const tableAreaRef = useRef<HTMLDivElement>(null);
  const tableHeadRef = useRef<HTMLTableSectionElement>(null);

  const filtered = useMemo(
    () => filterProducts(items, query, inStockOnly),
    [inStockOnly, items, query],
  );

  const desktopPages = pageCount(filtered.length, desktopPageSize);
  const desktopPage = clampPage(page, desktopPages);
  const desktopRows = filtered.slice(
    (desktopPage - 1) * desktopPageSize,
    desktopPage * desktopPageSize,
  );

  const phonePages = pageCount(filtered.length, MOBILE_PAGE_SIZE);
  const phonePage = clampPage(page, phonePages);
  const phoneRows = filtered.slice(
    (phonePage - 1) * MOBILE_PAGE_SIZE,
    phonePage * MOBILE_PAGE_SIZE,
  );

  useEffect(() => {
    const area = tableAreaRef.current;
    if (!area) return;

    const media = window.matchMedia("(min-width: 80rem)");
    let frame = 0;

    function measure() {
      const current = tableAreaRef.current;
      if (!current || !media.matches) return;
      const headHeight =
        tableHeadRef.current?.getBoundingClientRect().height ?? 0;
      const next = pageSizeForHeight(current.clientHeight - headHeight);
      setDesktopPageSize((size) => (size === next ? size : next));
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    }

    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(area);
    media.addEventListener("change", schedule);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      media.removeEventListener("change", schedule);
    };
  }, []);

  function cartLineFor(itemId: string) {
    return cartLines.find((line) => line.itemId === itemId);
  }

  function lastPriceFor(item: ItemListItem) {
    return lastPriceLabel(item, lastPriceForItem(lastPrices, item.id));
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 xl:h-full xl:min-h-0 xl:flex-1">
      <div className="hidden min-h-0 flex-1 flex-col overflow-hidden rounded-control border border-line bg-card xl:flex">
        <div ref={tableAreaRef} className="min-h-0 flex-1 overflow-hidden">
          <table className="w-full table-fixed border-collapse text-table">
            <thead ref={tableHeadRef}>
              <tr className="h-control-compact border-b border-line">
                <th
                  scope="col"
                  className="px-3 text-left text-small font-semibold text-muted"
                >
                  {strings.sale.picker.product}
                </th>
                <th
                  scope="col"
                  className="w-36 px-3 text-right text-small font-semibold text-muted"
                >
                  {strings.sale.picker.stock}
                </th>
                <th
                  scope="col"
                  className="w-32 px-3 text-right text-small font-semibold text-muted"
                >
                  {strings.sale.picker.lastPrice}
                </th>
                <th scope="col" className="w-add-col px-3">
                  <span className="sr-only">{strings.sale.picker.add}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {desktopRows.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <EmptyProducts hasItems={items.length > 0} />
                  </td>
                </tr>
              ) : (
                desktopRows.map((item) => {
                  const price = lastPriceFor(item);
                  return (
                    <tr
                      key={item.id}
                      className="h-table-row border-b border-row last:border-0"
                    >
                      <td className="px-3 py-0">
                        <p
                          className="truncate text-ink"
                          title={
                            item.sku
                              ? `${item.name} (${item.sku})`
                              : item.name
                          }
                        >
                          <span className="font-bold">{item.name}</span>
                          {item.sku ? (
                            <span className="ml-1.5 text-muted">
                              {item.sku}
                            </span>
                          ) : null}
                        </p>
                      </td>
                      <td className="px-3 py-0">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <span className="tabular-nums text-ink">
                            {formatQuantity(item.balance)}{" "}
                            <span className="text-muted">
                              {item.baseUnit}
                            </span>
                          </span>
                          <StockStatus item={item} />
                        </div>
                      </td>
                      <td className="px-3 py-0 text-right text-small tabular-nums text-muted">
                        {price ?? "—"}
                      </td>
                      <td className="px-3 py-0 text-right">
                        <AddButton
                          item={item}
                          line={cartLineFor(item.id)}
                          atMax={atMaxQuantity(cartLines, item)}
                          onAdd={onAdd}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={desktopPage}
          pageSize={desktopPageSize}
          total={filtered.length}
          onPageChange={onPageChange}
          className="shrink-0"
        />
      </div>

      <div className="overflow-hidden rounded-control border border-line bg-card xl:hidden">
        {phoneRows.length === 0 ? (
          <EmptyProducts hasItems={items.length > 0} />
        ) : (
          <ul>
            {phoneRows.map((item) => {
              const price = lastPriceFor(item);
              return (
                <li
                  key={item.id}
                  className="flex items-center gap-2 border-b border-row px-3 py-1.5 last:border-0"
                >
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-body text-ink"
                      title={
                        item.sku ? `${item.name} (${item.sku})` : item.name
                      }
                    >
                      <span className="font-bold">{item.name}</span>
                      {item.sku ? (
                        <span className="ml-1.5 text-small text-muted">
                          {item.sku}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-small text-muted">
                      <span className="truncate">
                        {formatQuantity(item.balance)} {item.baseUnit}
                        {" · "}
                        {price ?? "—"}
                      </span>
                      <StockStatus item={item} />
                    </p>
                  </div>
                  <AddButton
                    item={item}
                    line={cartLineFor(item.id)}
                    atMax={atMaxQuantity(cartLines, item)}
                    onAdd={onAdd}
                  />
                </li>
              );
            })}
          </ul>
        )}

        <Pagination
          page={phonePage}
          pageSize={MOBILE_PAGE_SIZE}
          total={filtered.length}
          onPageChange={onPageChange}
          className="min-h-touch"
        />
      </div>
    </div>
  );
}
