import { useState } from 'react';
import {
  Check,
  Lock,
  Minus,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CatalogItem,
  Invoice,
  InvoiceLineItem,
  InvoiceStage,
  PaymentState,
  calculateInvoiceTotals,
  createId,
  formatFullCurrency,
  formatPriceRangeHint,
  formatShortCurrency,
  getInvoiceStage,
  getInvoiceStatusBadge,
  getStageIndex,
  isFullPaymentReceived,
} from '../types/shop';

interface InvoiceFormProps {
  invoice: Invoice;
  catalog: CatalogItem[];
  isSavedInvoice: boolean;
  onChange: (updated: Invoice) => void;
  onSave: () => void;
  onOpenAiParser: () => void;
}

const STAGES: InvoiceStage[] = [
  'Awaiting Deposit',
  'In Preparation',
  'Awaiting Final Payment',
  'Delivered',
];

export function InvoiceForm({
  invoice,
  catalog,
  isSavedInvoice,
  onChange,
  onSave,
  onOpenAiParser,
}: InvoiceFormProps) {
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>('');
  const { total, firstPayment, finalPayment } = calculateInvoiceTotals(invoice.items);
  const currentStage = getInvoiceStage(invoice.payment);
  const currentStageIdx = getStageIndex(currentStage);
  const statusBadge = getInvoiceStatusBadge(invoice.payment);
  const canDeliver = isFullPaymentReceived(invoice.payment);

  const updateField = <K extends keyof Invoice>(field: K, value: Invoice[K]) => {
    onChange({
      ...invoice,
      [field]: value,
      updatedAt: new Date().toISOString(),
    });
  };

  const addCatalogItem = (catItem: CatalogItem) => {
    const existingIndex = invoice.items.findIndex(
      (line) => !line.isCustom && line.catalogItemId === catItem.id && line.unitPrice === catItem.defaultPrice,
    );
    if (existingIndex >= 0) {
      const next = invoice.items.map((line, idx) =>
        idx === existingIndex ? { ...line, quantity: line.quantity + 1 } : line,
      );
      updateField('items', next);
      return;
    }

    const newLine: InvoiceLineItem = {
      id: createId('line'),
      catalogItemId: catItem.id,
      name: catItem.name,
      quantity: 1,
      unitPrice: catItem.defaultPrice,
      unitLabel: catItem.unitLabel,
      isCustom: false,
      minPrice: catItem.minPrice,
      maxPrice: catItem.maxPrice,
    };
    updateField('items', [...invoice.items, newLine]);
  };

  const addCustomItem = () => {
    const newLine: InvoiceLineItem = {
      id: createId('custom'),
      name: '',
      quantity: 1,
      unitPrice: 0,
      unitLabel: 'each',
      isCustom: true,
    };
    updateField('items', [...invoice.items, newLine]);
  };

  const updateLine = (lineId: string, patch: Partial<InvoiceLineItem>) => {
    const next = invoice.items.map((line) => (line.id === lineId ? { ...line, ...patch } : line));
    updateField('items', next);
  };

  const removeLine = (lineId: string) => {
    updateField(
      'items',
      invoice.items.filter((line) => line.id !== lineId),
    );
  };

  const togglePaymentFlag = (key: keyof PaymentState) => {
    const next: PaymentState = { ...invoice.payment };
    if (key === 'delivered') {
      if (!canDeliver) return;
      next.delivered = !next.delivered;
    } else {
      next[key] = !next[key];
      // Strict 50/50 rule: revoke delivered if full payment is no longer received
      if (!next.depositPaid || !next.finalPaid) {
        next.delivered = false;
      }
    }
    updateField('payment', next);
  };

  const statusToneClass =
    statusBadge === 'Delivered'
      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
      : statusBadge === 'Paid in Full'
        ? 'border-[#F5B942]/45 bg-[#F5B942]/15 text-[#FCD34D]'
        : statusBadge === 'Deposit Paid'
          ? 'border-[#A855F7]/45 bg-[#A855F7]/15 text-[#D8B4FE]'
          : 'border-rose-500/40 bg-rose-500/12 text-rose-300';

  return (
    <div className="space-y-6">
      {/* Section 1: Invoice Details */}
      <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-pixel text-base tracking-wide text-[#F4F1FA]">Order Details</h2>
            <p className="mt-1 text-xs text-[#9E94B8]">
              {isSavedInvoice ? 'Editing saved invoice' : 'Draft invoice'} · Auto-stored in browser
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${statusToneClass}`}
            >
              {statusBadge}
            </span>
            <button
              type="button"
              onClick={onSave}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#A855F7] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9333EA] whitespace-nowrap shrink-0"
            >
              <Save className="h-4 w-4" />
              {isSavedInvoice ? 'Update Invoice' : 'Save Invoice'}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="invoice-number" className="block text-xs font-medium text-[#9E94B8]">
              Invoice Number
            </label>
            <input
              id="invoice-number"
              type="text"
              value={invoice.invoiceNumber}
              onChange={(e) => updateField('invoiceNumber', e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2.5 font-mono text-sm text-[#F4F1FA] tabular-nums focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="invoice-date" className="block text-xs font-medium text-[#9E94B8]">
              Invoice Date
            </label>
            <input
              id="invoice-date"
              type="date"
              value={invoice.date}
              onChange={(e) => updateField('date', e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2.5 font-mono text-sm text-[#F4F1FA] tabular-nums focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="customer-ign" className="block text-xs font-medium text-[#9E94B8]">
              Customer Name / IGN
            </label>
            <input
              id="customer-ign"
              type="text"
              placeholder="e.g. EnderKnight99"
              value={invoice.customerName}
              onChange={(e) => updateField('customerName', e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2.5 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="invoice-notes" className="block text-xs font-medium text-[#9E94B8]">
            Order Notes (enchants, trim styles, delivery coords)
          </label>
          <textarea
            id="invoice-notes"
            rows={2}
            placeholder="Silence trim in Amethyst, Mending + Unbreaking III on all pieces..."
            value={invoice.notes}
            onChange={(e) => updateField('notes', e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
          />
        </div>
      </section>

      {/* Section 2: Catalog Quick-Add & Line Items */}
      <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-pixel text-base tracking-wide text-[#F4F1FA]">Line Items</h2>
            <p className="mt-1 text-xs text-[#9E94B8]">
              Click any catalog item below, pick from the dropdown, or add a custom item
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAiParser}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A855F7]/35 bg-[#A855F7]/10 px-3 py-1.5 text-xs font-medium text-[#D8B4FE] transition-colors hover:bg-[#A855F7]/20 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Parse Discord DM
          </button>
        </div>

        {/* Quick-Add Buttons */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {catalog.map((item) => {
            const rangeHint = formatPriceRangeHint(item.minPrice, item.maxPrice);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => addCatalogItem(item)}
                className="group flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-[#2B2145] bg-[#09070F] px-3.5 py-2.5 text-left transition-colors hover:border-[#A855F7]/70 hover:bg-[#1A142B]"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[#F4F1FA] group-hover:text-white">
                    {item.name}
                  </div>
                  <div className="mt-0.5 text-xs text-[#9E94B8]">
                    {rangeHint ? `Range ${rangeHint}` : item.unitLabel}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[#F5B942] tabular-nums">
                    {formatShortCurrency(item.defaultPrice)}
                  </span>
                  <Plus className="h-4 w-4 text-[#A855F7]" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Dropdown + Custom Item Row */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <select
            aria-label="Add item from catalog dropdown"
            value={selectedCatalogId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedCatalogId('');
              const found = catalog.find((c) => c.id === id);
              if (found) addCatalogItem(found);
            }}
            className="min-h-[42px] flex-1 rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-sm text-[#F4F1FA] focus:border-[#A855F7] focus:outline-none"
          >
            <option value="">Select from catalog dropdown...</option>
            {catalog.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {formatFullCurrency(c.defaultPrice)} ({formatShortCurrency(c.defaultPrice)})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={addCustomItem}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#F5B942]/45 bg-[#F5B942]/10 px-4 py-2 text-sm font-semibold text-[#FCD34D] transition-colors hover:bg-[#F5B942]/20 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Custom Item
          </button>
        </div>

        {/* Active Line Items */}
        <div className="mt-5 border-t border-[#2B2145] pt-5">
          {invoice.items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#2B2145] bg-[#09070F]/60 px-4 py-8 text-center">
              <p className="text-sm font-medium text-[#F4F1FA]">No items added to this invoice yet</p>
              <p className="mt-1 text-xs text-[#9E94B8]">
                Click any preset item above or add a custom item to calculate totals and the 50/50 split.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {invoice.items.map((line) => {
                const rangeHint = formatPriceRangeHint(line.minPrice, line.maxPrice);
                const outOfRange =
                  (typeof line.minPrice === 'number' && line.unitPrice < line.minPrice) ||
                  (typeof line.maxPrice === 'number' && line.unitPrice > line.maxPrice);
                const lineSubtotal = line.quantity * line.unitPrice;

                return (
                  <div
                    key={line.id}
                    className="rounded-lg border border-[#2B2145] bg-[#09070F] p-3.5"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
                      {/* Item Name */}
                      <div className="sm:col-span-5">
                        <label className="sr-only">Item name</label>
                        <input
                          type="text"
                          value={line.name}
                          placeholder="Custom item name..."
                          onChange={(e) => updateLine(line.id, { name: e.target.value })}
                          className="w-full rounded-md border border-[#2B2145] bg-[#120E1E] px-3 py-2 text-sm font-medium text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
                        />
                        {rangeHint && (
                          <p
                            className={`mt-1 text-xs ${
                              outOfRange ? 'text-amber-400' : 'text-[#9E94B8]'
                            }`}
                          >
                            Allowed range: {rangeHint} ({formatFullCurrency(line.minPrice!)} –{' '}
                            {formatFullCurrency(line.maxPrice!)})
                          </p>
                        )}
                      </div>

                      {/* Quantity */}
                      <div className="flex items-center gap-1.5 sm:col-span-3">
                        <button
                          type="button"
                          onClick={() =>
                            updateLine(line.id, { quantity: Math.max(1, line.quantity - 1) })
                          }
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#2B2145] bg-[#120E1E] text-[#F4F1FA] hover:border-[#A855F7]"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(line.id, {
                              quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                            })
                          }
                          aria-label="Quantity"
                          className="h-9 w-full min-w-[48px] rounded-md border border-[#2B2145] bg-[#120E1E] px-2 text-center font-mono text-sm text-[#F4F1FA] tabular-nums focus:border-[#A855F7] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => updateLine(line.id, { quantity: line.quantity + 1 })}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#2B2145] bg-[#120E1E] text-[#F4F1FA] hover:border-[#A855F7]"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Editable Unit Price */}
                      <div className="sm:col-span-3">
                        <label className="sr-only">Unit price</label>
                        <input
                          type="number"
                          min={0}
                          step={50000}
                          value={line.unitPrice}
                          onChange={(e) =>
                            updateLine(line.id, {
                              unitPrice: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={`h-9 w-full rounded-md border bg-[#120E1E] px-2.5 text-right font-mono text-sm text-[#F4F1FA] tabular-nums focus:outline-none ${
                            outOfRange
                              ? 'border-amber-500/70 focus:border-amber-400'
                              : 'border-[#2B2145] focus:border-[#A855F7]'
                          }`}
                        />
                      </div>

                      {/* Remove Button */}
                      <div className="flex items-center justify-between sm:col-span-1 sm:justify-end">
                        <span className="font-mono text-xs text-[#F5B942] tabular-nums sm:hidden">
                          Subtotal: {formatFullCurrency(lineSubtotal)} ({formatShortCurrency(lineSubtotal)})
                        </span>
                        <button
                          type="button"
                          onClick={() => removeLine(line.id)}
                          className="flex h-9 w-9 items-center justify-center rounded-md text-[#9E94B8] transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                          aria-label={`Remove ${line.name || 'item'}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 hidden items-center justify-between border-t border-[#1D1631] pt-2 text-xs sm:flex">
                      <span className="text-[#9E94B8]">
                        {line.isCustom ? 'Custom item' : `Catalog · ${line.unitLabel || 'each'}`}
                      </span>
                      <span className="font-mono font-medium text-[#F4F1FA] tabular-nums">
                        Line Total:{' '}
                        <span className="text-[#F5B942]">{formatFullCurrency(lineSubtotal)}</span>{' '}
                        <span className="text-[#9E94B8]">({formatShortCurrency(lineSubtotal)})</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Total Summary Bar */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#2B2145] pt-4">
            <span className="text-sm font-medium text-[#9E94B8]">Order Total</span>
            <div className="text-right">
              <div className="font-mono text-2xl font-bold text-[#F5B942] tabular-nums">
                {formatFullCurrency(total)}
              </div>
              <div className="font-mono text-xs font-medium text-[#C084FC] tabular-nums">
                Short format: {formatShortCurrency(total)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: 50/50 Payment Policy & 4-Stage Tracker */}
      <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-pixel text-base tracking-wide text-[#F4F1FA]">
              50/50 Payment Policy
            </h2>
            <p className="mt-1 text-xs text-[#9E94B8]">
              Stage: <span className="font-medium text-[#D8B4FE]">{currentStage}</span>
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${statusToneClass}`}
          >
            {statusBadge}
          </span>
        </div>

        {/* 50/50 Split Numbers */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-[#2B2145] bg-[#09070F] p-4">
            <div className="flex items-center justify-between text-xs text-[#9E94B8]">
              <span>First Payment (50% Deposit)</span>
              <span
                className={
                  invoice.payment.depositPaid ? 'font-semibold text-emerald-400' : 'text-amber-300'
                }
              >
                {invoice.payment.depositPaid ? 'Received' : 'Pending'}
              </span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#F4F1FA] tabular-nums">
              {formatFullCurrency(firstPayment)}
            </div>
            <div className="font-mono text-xs text-[#F5B942] tabular-nums">
              {formatShortCurrency(firstPayment)}
            </div>
          </div>

          <div className="rounded-lg border border-[#2B2145] bg-[#09070F] p-4">
            <div className="flex items-center justify-between text-xs text-[#9E94B8]">
              <span>Final Payment (50% Before Delivery)</span>
              <span
                className={
                  invoice.payment.finalPaid ? 'font-semibold text-emerald-400' : 'text-amber-300'
                }
              >
                {invoice.payment.finalPaid ? 'Received' : 'Pending'}
              </span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#F4F1FA] tabular-nums">
              {formatFullCurrency(finalPayment)}
            </div>
            <div className="font-mono text-xs text-[#F5B942] tabular-nums">
              {formatShortCurrency(finalPayment)}
            </div>
          </div>
        </div>

        {/* 4-Stage Visual Tracker */}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STAGES.map((stage, idx) => {
            const isCompleted = idx < currentStageIdx || (idx === 3 && currentStage === 'Delivered');
            const isActive = idx === currentStageIdx;
            return (
              <div
                key={stage}
                className={`rounded-lg border px-3 py-2.5 transition-colors ${
                  isCompleted
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : isActive
                      ? 'border-[#A855F7] bg-[#A855F7]/15 text-[#F4F1FA]'
                      : 'border-[#2B2145] bg-[#09070F] text-[#9E94B8]'
                }`}
              >
                <div className="font-mono text-[11px] opacity-75">Step 0{idx + 1}</div>
                <div className="mt-0.5 text-xs font-semibold leading-snug">{stage}</div>
              </div>
            );
          })}
        </div>

        {/* Interactive Milestone Toggles */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {(
            [
              {
                key: 'depositPaid' as const,
                label: 'Deposit Paid (50%)',
                helper: 'Starts order preparation',
                disabled: false,
              },
              {
                key: 'orderCompleted' as const,
                label: 'Order Completed',
                helper: 'Items crafted and ready for pickup',
                disabled: false,
              },
              {
                key: 'finalPaid' as const,
                label: 'Final Paid (50%)',
                helper: 'Clears remaining balance',
                disabled: false,
              },
              {
                key: 'delivered' as const,
                label: 'Delivered',
                helper: canDeliver
                  ? 'Full payment verified — ready to close'
                  : 'Locked until Deposit + Final Paid',
                disabled: !canDeliver,
              },
            ] as const
          ).map((ctrl) => {
            const checked = invoice.payment[ctrl.key];
            return (
              <button
                key={ctrl.key}
                type="button"
                disabled={ctrl.disabled}
                onClick={() => togglePaymentFlag(ctrl.key)}
                className={`flex min-h-[52px] items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                  checked
                    ? 'border-emerald-500/50 bg-emerald-500/12 text-[#F4F1FA]'
                    : ctrl.disabled
                      ? 'cursor-not-allowed border-[#231B38] bg-[#09070F]/60 text-[#685E82]'
                      : 'border-[#2B2145] bg-[#09070F] text-[#F4F1FA] hover:border-[#A855F7]'
                }`}
              >
                <div
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                    checked
                      ? 'border-emerald-400 bg-emerald-500 text-[#09070F]'
                      : ctrl.disabled
                        ? 'border-[#2B2145] bg-[#120E1E] text-[#685E82]'
                        : 'border-[#4D3B78] bg-[#120E1E]'
                  }`}
                >
                  {checked ? (
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  ) : ctrl.disabled ? (
                    <Lock className="h-3 w-3" />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{ctrl.label}</div>
                  <div className="truncate text-xs text-[#9E94B8]">{ctrl.helper}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
