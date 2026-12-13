import {
  CatalogItem,
  DEFAULT_CATALOG,
  Invoice,
  createId,
  getTodayDateString,
} from '../types/shop';

const KEYS = {
  CATALOG: 'prs_catalog_v1',
  INVOICES: 'prs_invoices_v1',
  COUNTER: 'prs_invoice_counter_v1',
  CUSTOM_SVG: 'prs_custom_emblem_svg_v1',
  DISCORD_WEBHOOK: 'prs_discord_webhook_v1',
} as const;

export const DISCORD_WEBHOOK_REGEX =
  /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d{17,22}\/[A-Za-z0-9_-]{20,}$/i;

export function isValidDiscordWebhookUrl(url: string): boolean {
  return DISCORD_WEBHOOK_REGEX.test(url.trim());
}

export function loadDiscordWebhookUrl(): string {
  try {
    return localStorage.getItem(KEYS.DISCORD_WEBHOOK) || '';
  } catch {
    return '';
  }
}

export function saveDiscordWebhookUrl(url: string): void {
  const trimmed = url.trim();
  if (!trimmed) {
    localStorage.removeItem(KEYS.DISCORD_WEBHOOK);
  } else {
    localStorage.setItem(KEYS.DISCORD_WEBHOOK, trimmed);
  }
}

export function loadCatalog(): CatalogItem[] {
  try {
    const raw = localStorage.getItem(KEYS.CATALOG);
    if (!raw) return DEFAULT_CATALOG;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_CATALOG;
    return parsed.filter(
      (item): item is CatalogItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.defaultPrice === 'number',
    );
  } catch {
    return DEFAULT_CATALOG;
  }
}

export function saveCatalog(catalog: CatalogItem[]): void {
  localStorage.setItem(KEYS.CATALOG, JSON.stringify(catalog));
}

export function loadInvoices(): Invoice[] {
  try {
    const raw = localStorage.getItem(KEYS.INVOICES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (inv): inv is Invoice =>
        typeof inv === 'object' &&
        inv !== null &&
        typeof inv.id === 'string' &&
        typeof inv.invoiceNumber === 'string' &&
        Array.isArray(inv.items),
    );
  } catch {
    return [];
  }
}

export function saveInvoices(invoices: Invoice[]): void {
  localStorage.setItem(KEYS.INVOICES, JSON.stringify(invoices));
}

export function loadInvoiceCounter(existingInvoices: Invoice[]): number {
  let highestFromInvoices = 0;
  for (const inv of existingInvoices) {
    const match = inv.invoiceNumber.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > highestFromInvoices) {
        highestFromInvoices = n;
      }
    }
  }

  try {
    const raw = localStorage.getItem(KEYS.COUNTER);
    const stored = raw ? parseInt(raw, 10) : 1;
    const validStored = Number.isFinite(stored) && stored >= 1 ? stored : 1;
    return Math.max(validStored, highestFromInvoices + 1);
  } catch {
    return Math.max(1, highestFromInvoices + 1);
  }
}

export function saveInvoiceCounter(nextNumber: number): void {
  localStorage.setItem(KEYS.COUNTER, String(Math.max(1, nextNumber)));
}

export function loadCustomEmblemSvg(): string | null {
  try {
    return localStorage.getItem(KEYS.CUSTOM_SVG);
  } catch {
    return null;
  }
}

export function saveCustomEmblemSvg(svg: string | null): void {
  if (!svg) {
    localStorage.removeItem(KEYS.CUSTOM_SVG);
  } else {
    localStorage.setItem(KEYS.CUSTOM_SVG, svg);
  }
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  shop: string;
  nextCounter: number;
  catalog: CatalogItem[];
  invoices: Invoice[];
}

export function buildBackupPayload(
  invoices: Invoice[],
  catalog: CatalogItem[],
  nextCounter: number,
): BackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    shop: "Panda/Raven's Shop",
    nextCounter,
    catalog,
    invoices,
  };
}

export function parseBackupJson(rawText: string): {
  invoices: Invoice[];
  catalog?: CatalogItem[];
  nextCounter?: number;
} {
  const parsed = JSON.parse(rawText);
  const rawInvoices = Array.isArray(parsed) ? parsed : parsed?.invoices;
  if (!Array.isArray(rawInvoices)) {
    throw new Error('Invalid backup file: expected an invoices array.');
  }

  const normalizedInvoices: Invoice[] = rawInvoices.map((inv: Record<string, unknown>, idx: number) => ({
    id: typeof inv.id === 'string' ? inv.id : createId(`imp-${idx}`),
    invoiceNumber:
      typeof inv.invoiceNumber === 'string' && inv.invoiceNumber.trim()
        ? inv.invoiceNumber.trim()
        : `PRS-${String(idx + 1).padStart(4, '0')}`,
    date: typeof inv.date === 'string' ? inv.date : getTodayDateString(),
    customerName: typeof inv.customerName === 'string' ? inv.customerName : '',
    notes: typeof inv.notes === 'string' ? inv.notes : '',
    items: Array.isArray(inv.items)
      ? inv.items.map((item: Record<string, unknown>) => ({
          id: typeof item.id === 'string' ? item.id : createId('line'),
          catalogItemId: typeof item.catalogItemId === 'string' ? item.catalogItemId : undefined,
          name: typeof item.name === 'string' ? item.name : 'Item',
          quantity: typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1,
          unitPrice: typeof item.unitPrice === 'number' && item.unitPrice >= 0 ? item.unitPrice : 0,
          unitLabel: typeof item.unitLabel === 'string' ? item.unitLabel : undefined,
          isCustom: Boolean(item.isCustom),
          minPrice: typeof item.minPrice === 'number' ? item.minPrice : undefined,
          maxPrice: typeof item.maxPrice === 'number' ? item.maxPrice : undefined,
        }))
      : [],
    payment: {
      depositPaid: Boolean((inv.payment as Record<string, unknown> | undefined)?.depositPaid),
      orderCompleted: Boolean((inv.payment as Record<string, unknown> | undefined)?.orderCompleted),
      finalPaid: Boolean((inv.payment as Record<string, unknown> | undefined)?.finalPaid),
      delivered:
        Boolean((inv.payment as Record<string, unknown> | undefined)?.delivered) &&
        Boolean((inv.payment as Record<string, unknown> | undefined)?.depositPaid) &&
        Boolean((inv.payment as Record<string, unknown> | undefined)?.finalPaid),
    },
    createdAt: typeof inv.createdAt === 'string' ? inv.createdAt : new Date().toISOString(),
    updatedAt: typeof inv.updatedAt === 'string' ? inv.updatedAt : new Date().toISOString(),
  }));

  const catalog = Array.isArray(parsed?.catalog) ? (parsed.catalog as CatalogItem[]) : undefined;
  const nextCounter = typeof parsed?.nextCounter === 'number' ? parsed.nextCounter : undefined;

  return { invoices: normalizedInvoices, catalog, nextCounter };
}
