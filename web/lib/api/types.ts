export type Role = "Owner" | "Sales" | "Warehouse" | "Accountant";

export type ApiError = {
  code: string;
  message: string;
  field?: string | null;
};

export type LoginResponse = {
  token: string;
  expiresAt: string;
  businessId: string;
  name: string;
  role: Role | null;
};

export type MeResponse = {
  id: string;
  email: string | null;
  displayName: string;
  businessId: string;
  role: Role | null;
  isActive: boolean;
};

export type LowStockItem = {
  itemId: string;
  name: string;
  baseUnit: string;
  balance: number;
  reorderLevel: number;
};

export type StockAdjustment = {
  id: string;
  itemId: string;
  itemName: string | null;
  unit: string | null;
  quantity: number;
  reason: string;
  occurredAt: string;
};

export type AgingBuckets = {
  days0To30: number;
  days31To60: number;
  days61To90: number;
  over90: number;
};

export type DailySummary = {
  date: string;
  timeZone: string;
  dayStartUtc: string;
  dayEndUtc: string;
  cashSales: number;
  creditSales: number;
  totalSales: number;
  voids: number;
  netSales: number;
  collections: number;
  paymentVoids: number;
  netCollections: number;
  totalOwed: number;
  overdue: number;
  customerCredit: number;
  aging: AgingBuckets;
  lowStock: LowStockItem[];
  adjustments: StockAdjustment[];
};

export type CustomerSummary = {
  id: string;
  name: string;
  phone: string | null;
  creditLimit: number | null;
  balanceOwed: number;
  overdue: number;
  customerCredit: number;
  lastPaymentAt: string | null;
};

export type InvoiceListItem = {
  id: string;
  number: string;
  issuedAt: string;
  type: "Cash" | "Credit";
  customerId: string | null;
  customerName: string | null;
  dueDate: string | null;
  total: number;
  voided: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  createdByUserId: string | null;
  createdByName: string | null;
  voidedByUserId: string | null;
};

export type SellingUnit = {
  unitName: string;
  factorToBase: number;
};

export type ItemListItem = {
  id: string;
  name: string;
  sku: string | null;
  baseUnit: string;
  reorderLevel: number;
  balance: number;
  isLow: boolean;
  sellingUnits: SellingUnit[];
};

/** The backend serializes MovementType as its numeric enum value. */
export type BinCardEntry = {
  date: string;
  type: number;
  change: number;
  runningBalance: number;
  reason: string | null;
};

export type InvoiceWarning = {
  code: "insufficient_stock";
  itemId: string;
  name: string;
  requested: number;
  available: number;
  resultingBalance: number;
};

export type InvoiceCreateLine = {
  itemId: string;
  unit: string;
  quantity: number;
  unitPrice: number;
};

export type InvoiceCreateRequest = {
  type: "Cash" | "Credit";
  customerId: string | null;
  lines: InvoiceCreateLine[];
};

export type InvoiceCreateResponse = {
  id: string;
  number: string;
  type: "Cash" | "Credit";
  total: number;
  warnings: InvoiceWarning[];
  createdByUserId: string | null;
  createdByName: string | null;
  voided: boolean;
};

export type InvoiceDetailLine = {
  itemId: string;
  itemName: string | null;
  unitName: string;
  quantity: number;
  unitPrice: number;
  factorToBase: number;
  baseQuantity: number;
  lineTotal: number;
};

export type InvoiceDetail = {
  id: string;
  number: string;
  type: "Cash" | "Credit";
  customerId: string | null;
  customerName: string | null;
  issuedAt: string;
  dueDate: string | null;
  total: number;
  voided: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  voidedByUserId: string | null;
  voidedByName: string | null;
  createdByUserId: string | null;
  createdByName: string | null;
  lines: InvoiceDetailLine[];
};

export type PaymentMethod =
  | "Cash"
  | "BankTransfer"
  | "MobileMoney"
  | "Cheque";

export type PaymentListItem = {
  id: string;
  customerId: string;
  customerName: string | null;
  amount: number;
  method: PaymentMethod;
  receivedAt: string;
  reference: string | null;
  voided: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  createdByUserId: string | null;
  createdByName: string | null;
};

export type PaymentDetail = PaymentListItem & {
  voidedByUserId: string | null;
};

export type InvoiceVoidResponse = {
  id: string;
  number: string;
  type: "Cash" | "Credit";
  total: number;
  voided: true;
  voidedAt: string;
  voidReason: string;
  voidedByUserId: string;
  voidedByName: string | null;
  createdByUserId: string | null;
  createdByName: string | null;
};

export type PaymentVoidResponse = {
  id: string;
  customerId: string;
  amount: number;
  method: PaymentMethod;
  receivedAt: string;
  reference: string | null;
  voided: true;
  voidedAt: string;
  voidReason: string;
  voidedByUserId: string;
  createdByUserId: string | null;
  createdByName: string | null;
};

export type LastPrice = {
  itemId: string;
  unitName: string;
  unitPrice: number;
  customerId: string | null;
  forCustomer: boolean;
  issuedAt: string;
};

export type LedgerEntryType = "CashInvoice" | "CreditInvoice" | "Payment";

export type CustomerLedgerEntry = {
  date: string;
  type: LedgerEntryType;
  reference: string;
  amount: number;
  balance: number;
  affectsBalance: boolean;
  voided: boolean;
  voidReason: string | null;
};

export type CustomerLedger = {
  customer: {
    id: string;
    name: string;
    phone: string | null;
    creditLimit: number | null;
  };
  asOf: string;
  balance: number;
  customerCredit: number;
  aging: {
    days0To30: number;
    days31To60: number;
    days61To90: number;
    over90: number;
    total: number;
    overdue: number;
  };
  entries: CustomerLedgerEntry[];
};

export type UserSummary = {
  id: string;
  email: string | null;
  displayName: string;
  role: Role | null;
  isActive: boolean;
};
