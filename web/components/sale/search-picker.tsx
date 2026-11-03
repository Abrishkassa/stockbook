"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";

export type SearchOption = {
  id: string;
  label: string;
  meta?: string;
};

type SearchPickerProps = {
  inputId: string;
  label: string;
  /** Muted note in the desktop label row, for example the customer balance. */
  labelMeta?: string;
  labelAction?: ReactNode;
  placeholder: string;
  query: string;
  onQueryChange: (value: string) => void;
  options: SearchOption[];
  selectedId: string;
  onSelect: (option: SearchOption) => void;
  emptyText: string;
  error?: string;
  disabled?: boolean;
  /** Dense variant for the 380px sale panel and cart lines. */
  compact?: boolean;
};

const MAX_VISIBLE = 8;

export function SearchPicker({
  inputId,
  label,
  labelMeta,
  labelAction,
  placeholder,
  query,
  onQueryChange,
  options,
  selectedId,
  onSelect,
  emptyText,
  error,
  disabled = false,
  compact = false,
}: SearchPickerProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = `${inputId}-list`;
  const errorId = `${inputId}-error`;
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const matches = needle
      ? options.filter((option) =>
          `${option.label} ${option.meta ?? ""}`
            .toLocaleLowerCase()
            .includes(needle),
        )
      : options;

    return matches.slice(0, MAX_VISIBLE);
  }, [options, query]);

  function choose(option: SearchOption) {
    onSelect(option);
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  return (
    <div className="relative">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="shrink-0 text-small font-semibold text-ink"
        >
          {label}
        </label>
        <span className="flex min-w-0 items-center gap-1.5">
          {labelMeta ? (
            <span
              className="hidden min-w-0 truncate text-small font-normal text-muted xl:block"
              title={labelMeta}
            >
              {labelMeta}
            </span>
          ) : null}
          {labelAction}
        </span>
      </div>
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && activeIndex >= 0
            ? `${inputId}-option-${activeIndex}`
            : undefined
        }
        aria-invalid={error ? "true" : "false"}
        aria-describedby={error ? errorId : undefined}
        disabled={disabled}
        value={query}
        placeholder={placeholder}
        className={`mt-1.5 w-full rounded-control border border-line bg-card px-3 text-ink placeholder:text-muted/70 disabled:bg-page ${
          compact
            ? "h-control min-h-control text-body xl:h-control-compact xl:min-h-control-compact xl:text-small"
            : "h-12 text-body"
        }`}
        onChange={(event) => {
          onQueryChange(event.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Option clicks use onMouseDown, so the blur can close the list safely.
          setOpen(false);
          setActiveIndex(-1);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((current) =>
              Math.min(current + 1, filtered.length - 1),
            );
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((current) => Math.max(current - 1, 0));
          } else if (event.key === "Enter" && open && activeIndex >= 0) {
            const option = filtered[activeIndex];
            if (option) {
              event.preventDefault();
              choose(option);
            }
          } else if (event.key === "Escape") {
            setOpen(false);
            setActiveIndex(-1);
          }
        }}
      />

      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-control border border-line bg-card p-1"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-small text-muted">{emptyText}</li>
          ) : (
            filtered.map((option, index) => {
              const selected = option.id === selectedId;
              return (
                <li
                  key={option.id}
                  id={`${inputId}-option-${index}`}
                  role="option"
                  aria-selected={selected}
                  className={`cursor-pointer rounded-control px-3 py-2 ${
                    index === activeIndex
                      ? "bg-primary-tint text-primary"
                      : "text-ink hover:bg-page"
                  }`}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    choose(option);
                  }}
                >
                  <span className="block text-body font-semibold">
                    {option.label}
                  </span>
                  {option.meta ? (
                    <span className="mt-0.5 block text-small text-muted">
                      {option.meta}
                    </span>
                  ) : null}
                </li>
              );
            })
          )}
        </ul>
      ) : null}

      {error ? (
        <p id={errorId} className="mt-1.5 text-small text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
