export interface CatalogItem {
  id: string;
  name: string;
  defaultPrice: number;
  unitLabel: string;
  minPrice?: number;
  maxPrice?: number;
}

export interface InvoiceLineItem {
  id: string;
  catalogItemId?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  unitLabel?: string;
  isCustom?: boolean;
  minPrice?: number;
  maxPrice?: number;
}

export interface PaymentState {
  depositPaid: boolean;
  orderCompleted: boolean;
  finalPaid: boolean;
  delivered: boolean;
}

export type InvoiceStage =
  | 'Awaiting Deposit'
  | 'In Preparation'
  | 'Awaiting Final Payment'
  | 'Delivered';

export type InvoiceStatusBadge =
  | 'Unpaid'
  | 'Deposit Paid'
  | 'Paid in Full'
  | 'Delivered';

export interface Invoice {
  id: string;
  invoiceNumber: string;
  date: string;
  customerName: string;
  notes: string;
  items: InvoiceLineItem[];
  payment: PaymentState;
  createdAt: string;
  updatedAt: string;
}

export const SHOP_NAME = "Panda/Raven's Shop";

export const SHOP_EMBLEM_SRC = '/src/assets/images/shop_emblem_crown_1797152970006.jpg';
export const SHOP_BANNER_SRC = '/src/assets/images/end_shop_banner_1797152969621.jpg';

export const IMPORTANT_TERMS: readonly string[] = [
  'Orders will not be started until the initial 50% payment is received',
  'The remaining balance must be cleared before delivery',
  'Stock availability may change without prior notice',
  'Custom orders may require additional time',
  'Any changes after work has started must be discussed with the seller',
];

export const DEFAULT_CATALOG: CatalogItem[] = [
  {
    id: 'cat-diamond-tools',
    name: 'Fully Maxed Diamond Tools',
    defaultPrice: 1_000_000,
    unitLabel: 'each',
  },
  {
    id: 'cat-netherite-tools',
    name: 'Fully Maxed Netherite Tools',
    defaultPrice: 2_000_000,
    unitLabel: 'each',
  },
  {
    id: 'cat-diamond-armor',
    name: 'Fully Maxed Diamond Armor',
    defaultPrice: 1_500_000,
    unitLabel: 'each',
  },
  {
    id: 'cat-netherite-armor',
    name: 'Fully Maxed Netherite Armor',
    defaultPrice: 2_500_000,
    unitLabel: 'each',
  },
  {
    id: 'cat-armor-trims',
    name: 'Armor Trims',
    defaultPrice: 1_200_000,
    unitLabel: 'each',
  },
  {
    id: 'cat-netherite-upgrade',
    name: 'Netherite Upgrade',
    defaultPrice: 900_000,
    unitLabel: 'each',
  },
  {
    id: 'cat-shulker-books',
    name: 'Shulker Box of Books',
    defaultPrice: 2_600_000,
    unitLabel: 'per box',
  },
  {
    id: 'cat-elytras',
    name: 'Elytras',
    defaultPrice: 9_000_000,
    unitLabel: 'each',
    minPrice: 9_000_000,
    maxPrice: 10_000_000,
  },
];

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatInvoiceNumber(seq: number): string {
  return `PRS-${String(Math.max(1, seq)).padStart(4, '0')}`;
}

export function formatFullCurrency(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return safe.toLocaleString('en-US');
}

export function formatShortCurrency(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (safe >= 1_000_000_000) {
    return `${parseFloat((safe / 1_000_000_000).toFixed(2))}B`;
  }
  if (safe >= 1_000_000) {
    return `${parseFloat((safe / 1_000_000).toFixed(2))}M`;
  }
  if (safe >= 1_000) {
    return `${parseFloat((safe / 1_000).toFixed(1))}K`;
  }
  return String(Math.round(safe));
}

export function formatPriceRangeHint(minPrice?: number, maxPrice?: number): string | null {
  if (typeof minPrice === 'number' && typeof maxPrice === 'number' && maxPrice > minPrice) {
    return `${formatShortCurrency(minPrice)} – ${formatShortCurrency(maxPrice)}`;
  }
  return null;
}

export function calculateInvoiceTotals(items: InvoiceLineItem[]) {
  const total = items.reduce((sum, item) => {
    const qty = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
    const price = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0;
    return sum + qty * price;
  }, 0);
  const firstPayment = Math.ceil(total / 2);
  const finalPayment = Math.max(0, total - firstPayment);
  return { total, firstPayment, finalPayment };
}

export function isFullPaymentReceived(payment: PaymentState): boolean {
  return payment.depositPaid && payment.finalPaid;
}

export function getInvoiceStage(payment: PaymentState): InvoiceStage {
  if (payment.delivered && isFullPaymentReceived(payment)) {
    return 'Delivered';
  }
  if (payment.orderCompleted || payment.finalPaid) {
    return 'Awaiting Final Payment';
  }
  if (payment.depositPaid) {
    return 'In Preparation';
  }
  return 'Awaiting Deposit';
}

export function getStageIndex(stage: InvoiceStage): number {
  switch (stage) {
    case 'Awaiting Deposit':
      return 0;
    case 'In Preparation':
      return 1;
    case 'Awaiting Final Payment':
      return 2;
    case 'Delivered':
      return 3;
  }
}

export function getInvoiceStatusBadge(payment: PaymentState): InvoiceStatusBadge {
  if (payment.delivered && isFullPaymentReceived(payment)) {
    return 'Delivered';
  }
  if (isFullPaymentReceived(payment)) {
    return 'Paid in Full';
  }
  if (payment.depositPaid) {
    return 'Deposit Paid';
  }
  return 'Unpaid';
}

export function calculatePaidAmounts(invoice: Invoice): {
  total: number;
  received: number;
  outstanding: number;
} {
  const { total, firstPayment, finalPayment } = calculateInvoiceTotals(invoice.items);
  let received = 0;
  if (invoice.payment.depositPaid) received += firstPayment;
  if (invoice.payment.finalPaid) received += finalPayment;
  const outstanding = Math.max(0, total - received);
  return { total, received, outstanding };
}

export function createBlankInvoice(seq: number): Invoice {
  const now = new Date().toISOString();
  return {
    id: createId('inv'),
    invoiceNumber: formatInvoiceNumber(seq),
    date: getTodayDateString(),
    customerName: '',
    notes: '',
    items: [],
    payment: {
      depositPaid: false,
      orderCompleted: false,
      finalPaid: false,
      delivered: false,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function buildDiscordMarkdown(invoice: Invoice): string {
  const { total, firstPayment, finalPayment } = calculateInvoiceTotals(invoice.items);
  const status = getInvoiceStatusBadge(invoice.payment);
  const stage = getInvoiceStage(invoice.payment);

  const itemLines =
    invoice.items.length > 0
      ? invoice.items
          .map((item) => {
            const lineTotal = item.quantity * item.unitPrice;
            return `- **${item.name}** × ${item.quantity} @ ${formatFullCurrency(item.unitPrice)} (${formatShortCurrency(item.unitPrice)}) = **${formatFullCurrency(lineTotal)} (${formatShortCurrency(lineTotal)})**`;
          })
          .join('\n')
      : '- *(No items added yet)*';

  const lines = [
    `## 👑 ${SHOP_NAME} — INVOICE`,
    `**Invoice #:** \`${invoice.invoiceNumber}\` | **Date:** ${invoice.date}`,
    `**Customer (IGN):** ${invoice.customerName.trim() || 'TBD'}`,
    `**Status:** \`${status}\` · **Stage:** ${stage}`,
    '',
    '### Order Items',
    itemLines,
    '',
    '### 50/50 Payment Breakdown',
    `> **Order Total:** **${formatFullCurrency(total)}** (${formatShortCurrency(total)})`,
    `> **First Payment (50% Deposit):** ${formatFullCurrency(firstPayment)} (${formatShortCurrency(firstPayment)}) — ${invoice.payment.depositPaid ? '✅ Paid' : '⏳ Pending'}`,
    `> **Final Payment (50% Before Delivery):** ${formatFullCurrency(finalPayment)} (${formatShortCurrency(finalPayment)}) — ${invoice.payment.finalPaid ? '✅ Paid' : '⏳ Pending'}`,
  ];

  if (invoice.notes.trim()) {
    lines.push('', `**Notes:** ${invoice.notes.trim()}`);
  }

  lines.push(
    '',
    '### Important Terms',
    ...IMPORTANT_TERMS.map((term) => `• ${term}`),
  );

  return lines.join('\n');
}
