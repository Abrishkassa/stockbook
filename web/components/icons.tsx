import type { ReactNode } from "react";

/**
 * Inline SVG icons. The batch rules forbid an icon package, so every shape lives here.
 * Icons are decorative next to a text label or an aria-label, so they stay aria-hidden.
 */
export type IconName =
  | "home"
  | "sale"
  | "collections"
  | "invoices"
  | "payments"
  | "customers"
  | "stock"
  | "add-product"
  | "product-list"
  | "receive"
  | "adjust"
  | "reports"
  | "balance"
  | "movements"
  | "bin-card"
  | "settings"
  | "users"
  | "accounts"
  | "pin"
  | "more"
  | "close"
  | "chevron"
  | "search"
  | "copy"
  | "download"
  | "print"
  | "logout";

const shapes: Record<IconName, ReactNode> = {
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M10 21v-5h4v5" />
    </>
  ),
  sale: (
    <>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" />
      <path d="M9 8h6M9 12h6" />
    </>
  ),
  collections: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 9v6M18 9v6" />
    </>
  ),
  invoices: (
    <>
      <path d="M6 3h8l4 4v14H6V3z" />
      <path d="M14 3v4h4" />
      <path d="M9 12h6M9 16h6" />
    </>
  ),
  payments: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18" />
      <path d="M16 15h2" />
    </>
  ),
  customers: (
    <>
      <circle cx="9" cy="7.5" r="3" />
      <path d="M3 20c0-3 2.7-5 6-5s6 2 6 5" />
      <path d="M16 6.5a3 3 0 0 1 0 6" />
      <path d="M17.5 20c0-2-.7-3.6-2-4.4" />
    </>
  ),
  stock: (
    <>
      <path d="M3 7.5 12 3l9 4.5v9L12 21 3 16.5v-9z" />
      <path d="M3 7.5 12 12l9-4.5" />
      <path d="M12 12v9" />
    </>
  ),
  "add-product": (
    <>
      <path d="M3 7.5 12 3l9 4.5v9L12 21 3 16.5v-9z" />
      <path d="M3 7.5 12 12l9-4.5" />
      <path d="M12 14v5M9.5 16.5h5" />
    </>
  ),
  "product-list": (
    <>
      <path d="M8 6h12M8 12h12M8 18h12" />
      <circle cx="4" cy="6" r="1" />
      <circle cx="4" cy="12" r="1" />
      <circle cx="4" cy="18" r="1" />
    </>
  ),
  receive: (
    <>
      <path d="M12 3v10" />
      <path d="m8 9 4 4 4-4" />
      <path d="M4 17v4h16v-4" />
    </>
  ),
  adjust: (
    <>
      <path d="M4 8h9M18 8h2" />
      <circle cx="15" cy="8" r="2" />
      <path d="M4 16h3M12 16h8" />
      <circle cx="9" cy="16" r="2" />
    </>
  ),
  reports: (
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>
  ),
  balance: (
    <>
      <path d="M12 4v16M8 20h8" />
      <path d="M5 8h14" />
      <path d="m5 8-3 6h6L5 8z" />
      <path d="m19 8-3 6h6l-3-6z" />
    </>
  ),
  movements: (
    <>
      <path d="M4 8h13l-3-3" />
      <path d="M20 16H7l3 3" />
    </>
  ),
  "bin-card": (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M9 9v11" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 20c0-3 2.7-5 6-5s6 2 6 5" />
      <path d="M16 4.5a3 3 0 0 1 0 5.5" />
      <path d="M18 20c0-2.4-1-4.2-2.5-5" />
    </>
  ),
  accounts: (
    <>
      <path d="M3 21h18" />
      <path d="M5 21V10M9.5 21V10M14.5 21V10M19 21V10" />
      <path d="m3 10 9-6 9 6" />
    </>
  ),
  pin: (
    <>
      <path d="M9 3h6l-1 6 4 3v2H6v-2l4-3-1-6z" />
      <path d="M12 14v7" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="19" cy="12" r="1.5" />
    </>
  ),
  close: <path d="M5 5l14 14M19 5 5 19" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5h10" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12" />
      <path d="m8 11 4 4 4-4" />
      <path d="M4 21h16" />
    </>
  ),
  print: (
    <>
      <path d="M6 9V3h12v6" />
      <path d="M6 18H4v-7h16v7h-2" />
      <rect x="8" y="14" width="8" height="7" rx="1" />
    </>
  ),
  logout: (
    <>
      <path d="M15 4h4v16h-4" />
      <path d="M11 8l4 4-4 4" />
      <path d="M15 12H3" />
    </>
  ),
};

type IconProps = {
  name: IconName;
  size?: number;
  className?: string;
};

export function Icon({ name, size = 22, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {shapes[name]}
    </svg>
  );
}
