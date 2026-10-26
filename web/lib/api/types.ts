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

export type CustomerDetail = {
  id: string;
  name: string;
  phone: string | null;
  creditLimit: number | null;
};

export type LedgerEntryType = "CashInvoice" | "CreditInvoice" | "Payment";

export type LedgerEntry = {
  date: string;
  type: LedgerEntryType;
  reference: string;
  amount: number;
  balance: number;
  affectsBalance: boolean;
};

export type CustomerLedger = {
  customer: CustomerDetail;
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
  entries: LedgerEntry[];
};

export type PaymentMethod = "Cash" | "BankTransfer" | "MobileMoney" | "Cheque";

export type PaymentResponse = {
  id: string;
  customerId: string;
  amount: number;
  method: PaymentMethod;
  receivedAt: string;
  reference: string | null;
  createdByUserId: string | null;
  createdByName: string | null;
  voided: boolean;
};

export type CreateCustomerInput = {
  name: string;
  phone?: string | null;
  creditLimit?: number | null;
};

export type CreatePaymentInput = {
  customerId: string;
  amount: number;
  method: PaymentMethod;
  reference?: string | null;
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
