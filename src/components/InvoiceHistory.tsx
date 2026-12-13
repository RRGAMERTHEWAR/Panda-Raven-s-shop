import { useRef, useState } from 'react';
import {
  CopyPlus,
  Download,
  FolderOpen,
  HardDriveUpload,
  Search,
  Sheet,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Invoice,
  InvoiceStatusBadge,
  calculateInvoiceTotals,
  calculatePaidAmounts,
  formatFullCurrency,
  formatShortCurrency,
  getInvoiceStage,
  getInvoiceStatusBadge,
} from '../types/shop';

interface InvoiceHistoryProps {
  invoices: Invoice[];
  onOpenInvoice: (invoice: Invoice) => void;
  onDuplicateInvoice: (invoice: Invoice) => void;
  onRequestDeleteInvoice: (invoice: Invoice) => void;
  onExportJson: () => void;
  onImportJson: (rawText: string) => void;
  onExportSheets: (invoices: Invoice[]) => void;
  onBackupJsonToDrive: () => void;
  onCreateNew: () => void;
}

const STATUS_FILTERS: Array<'All' | InvoiceStatusBadge> = [
  'All',
  'Unpaid',
  'Deposit Paid',
  'Paid in Full',
  'Delivered',
];

export function InvoiceHistory({
  invoices,
  onOpenInvoice,
  onDuplicateInvoice,
  onRequestDeleteInvoice,
  onExportJson,
  onImportJson,
  onExportSheets,
  onBackupJsonToDrive,
  onCreateNew,
}: InvoiceHistoryProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | InvoiceStatusBadge>('All');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totals = invoices.reduce(
    (acc, inv) => {
      const { total, received, outstanding } = calculatePaidAmounts(inv);
      const { firstPayment } = calculateInvoiceTotals(inv.items);
      acc.totalInvoiced += total;
      acc.depositsReceived += inv.payment.depositPaid ? firstPayment : 0;
      acc.totalReceived += received;
      acc.outstanding += outstanding;
      return acc;
    },
    { totalInvoiced: 0, depositsReceived: 0, totalReceived: 0, outstanding: 0 },
  );

  const filtered = invoices.filter((inv) => {
    const badge = getInvoiceStatusBadge(inv.payment);
    if (statusFilter !== 'All' && badge !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      inv.customerName.toLowerCase().includes(q) ||
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.notes.toLowerCase().includes(q)
    );
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Top Revenue Summary Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
          <div className="text-xs font-medium text-[#9E94B8]">Total Invoiced</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#F4F1FA] tabular-nums">
            {formatFullCurrency(totals.totalInvoiced)}
          </div>
          <div className="mt-1 font-mono text-xs text-[#C084FC] tabular-nums">
            {formatShortCurrency(totals.totalInvoiced)} · {invoices.length} invoice
            {invoices.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
          <div className="text-xs font-medium text-[#9E94B8]">Deposits Received</div>
          <div className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {formatFullCurrency(totals.depositsReceived)}
          </div>
          <div className="mt-1 font-mono text-xs text-[#9E94B8] tabular-nums">
            {formatShortCurrency(totals.depositsReceived)} deposits ·{' '}
            {formatShortCurrency(totals.totalReceived)} total collected
          </div>
        </div>

        <div className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
          <div className="text-xs font-medium text-[#9E94B8]">Outstanding Balance</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#F5B942] tabular-nums">
            {formatFullCurrency(totals.outstanding)}
          </div>
          <div className="mt-1 font-mono text-xs text-[#9E94B8] tabular-nums">
            {formatShortCurrency(totals.outstanding)} remaining across open orders
          </div>
        </div>
      </div>

      {/* Controls & Backup Bar */}
      <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Search + Filter */}
          <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9E94B8]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer IGN or PRS-#..."
                className="min-h-[40px] w-full rounded-lg border border-[#2B2145] bg-[#09070F] py-2 pr-3 pl-9 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#09070F] p-1">
              {STATUS_FILTERS.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === status
                      ? 'bg-[#A855F7] text-white'
                      : 'text-[#9E94B8] hover:text-[#F4F1FA]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {/* Backup & Google Workspace Exports */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2B2145] bg-[#1A142B] px-3 py-1.5 text-xs font-medium text-[#F4F1FA] transition-colors hover:border-[#A855F7] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#C084FC]" />
              Export JSON
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2B2145] bg-[#1A142B] px-3 py-1.5 text-xs font-medium text-[#F4F1FA] transition-colors hover:border-[#A855F7] whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 text-[#C084FC]" />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => onExportSheets(filtered.length > 0 ? filtered : invoices)}
              disabled={invoices.length === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#F5B942]/40 bg-[#F5B942]/10 px-3 py-1.5 text-xs font-semibold text-[#FCD34D] transition-colors hover:bg-[#F5B942]/20 disabled:opacity-40 whitespace-nowrap"
            >
              <Sheet className="h-3.5 w-3.5" />
              Export Google Sheet
            </button>

            <button
              type="button"
              onClick={onBackupJsonToDrive}
              disabled={invoices.length === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2B2145] bg-[#1A142B] px-3 py-1.5 text-xs font-medium text-[#F4F1FA] transition-colors hover:border-[#A855F7] disabled:opacity-40 whitespace-nowrap"
            >
              <HardDriveUpload className="h-3.5 w-3.5 text-[#F5B942]" />
              Backup to Drive
            </button>
          </div>
        </div>

        {/* Invoice List */}
        <div className="mt-5">
          {invoices.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#2B2145] bg-[#09070F]/60 px-6 py-12 text-center">
              <p className="font-pixel text-sm text-[#F4F1FA]">No saved invoices yet</p>
              <p className="mt-2 text-sm text-[#9E94B8]">
                Create and save your first Panda/Raven&apos;s Shop invoice to track deposits and deliveries here.
              </p>
              <button
                type="button"
                onClick={onCreateNew}
                className="mt-5 inline-flex min-h-[40px] items-center rounded-lg bg-[#A855F7] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9333EA]"
              >
                Create First Invoice
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-[#2B2145] bg-[#09070F]/60 px-6 py-10 text-center text-sm text-[#9E94B8]">
              No invoices match your search or status filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#2B2145] text-xs text-[#9E94B8]">
                    <th className="py-3 pr-4 font-medium">Invoice</th>
                    <th className="px-3 py-3 font-medium">Customer IGN</th>
                    <th className="px-3 py-3 font-medium">Status &amp; Stage</th>
                    <th className="px-3 py-3 text-right font-medium">Total</th>
                    <th className="px-3 py-3 text-right font-medium">Outstanding</th>
                    <th className="py-3 pl-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D1631]">
                  {filtered.map((inv) => {
                    const badge = getInvoiceStatusBadge(inv.payment);
                    const stage = getInvoiceStage(inv.payment);
                    const { total, outstanding } = calculatePaidAmounts(inv);
                    const badgeStyle =
                      badge === 'Delivered'
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : badge === 'Paid in Full'
                          ? 'border-[#F5B942]/45 bg-[#F5B942]/15 text-[#FCD34D]'
                          : badge === 'Deposit Paid'
                            ? 'border-[#A855F7]/45 bg-[#A855F7]/15 text-[#D8B4FE]'
                            : 'border-rose-500/40 bg-rose-500/12 text-rose-300';

                    return (
                      <tr
                        key={inv.id}
                        className="transition-colors hover:bg-[#1A142B]/55"
                      >
                        <td className="py-3.5 pr-4">
                          <div className="font-mono text-sm font-semibold text-[#C084FC] tabular-nums">
                            {inv.invoiceNumber}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-[#9E94B8] tabular-nums">
                            {inv.date}
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="font-medium text-[#F4F1FA]">
                            {inv.customerName.trim() || 'Unnamed Customer'}
                          </div>
                          <div className="mt-0.5 text-xs text-[#9E94B8]">
                            {inv.items.length} line{inv.items.length === 1 ? '' : 's'}
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${badgeStyle}`}
                          >
                            {badge}
                          </span>
                          <div className="mt-1 text-xs text-[#9E94B8]">{stage}</div>
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                          <div className="text-sm font-semibold text-[#F4F1FA]">
                            {formatFullCurrency(total)}
                          </div>
                          <div className="text-xs text-[#F5B942]">{formatShortCurrency(total)}</div>
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                          <div
                            className={`text-sm font-semibold ${
                              outstanding === 0 ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {formatFullCurrency(outstanding)}
                          </div>
                          <div className="text-xs text-[#9E94B8]">
                            {formatShortCurrency(outstanding)}
                          </div>
                        </td>
                        <td className="py-3.5 pl-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenInvoice(inv)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2B2145] bg-[#09070F] px-2.5 text-xs font-medium text-[#F4F1FA] transition-colors hover:border-[#A855F7]"
                              title="Open & Edit"
                            >
                              <FolderOpen className="h-3.5 w-3.5 text-[#C084FC]" />
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateInvoice(inv)}
                              className="flex h-9 w-9 items-center justify-center rounded-md border border-[#2B2145] bg-[#09070F] text-[#9E94B8] transition-colors hover:border-[#A855F7] hover:text-[#F4F1FA]"
                              title="Duplicate invoice"
                              aria-label={`Duplicate ${inv.invoiceNumber}`}
                            >
                              <CopyPlus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestDeleteInvoice(inv)}
                              className="flex h-9 w-9 items-center justify-center rounded-md border border-[#2B2145] bg-[#09070F] text-[#9E94B8] transition-colors hover:border-rose-500/60 hover:text-rose-300"
                              title="Delete invoice"
                              aria-label={`Delete ${inv.invoiceNumber}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
