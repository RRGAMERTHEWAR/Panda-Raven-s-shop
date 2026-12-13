import { useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  Check,
  Copy,
  Crown,
  Download,
  FileText,
  HardDriveUpload,
  Loader2,
  Send,
} from 'lucide-react';
import DOMPurify from 'dompurify';
import {
  IMPORTANT_TERMS,
  Invoice,
  SHOP_EMBLEM_SRC,
  SHOP_NAME,
  buildDiscordMarkdown,
  calculateInvoiceTotals,
  formatFullCurrency,
  formatShortCurrency,
  getInvoiceStage,
  getInvoiceStatusBadge,
  getStageIndex,
} from '../types/shop';

interface InvoicePreviewProps {
  invoice: Invoice;
  customEmblemSvg: string | null;
  discordWebhookUrl: string;
  authToken: string;
  onOpenWebhookSettings: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
  onExportDoc: (invoice: Invoice) => void;
  onSavePngToDrive: (invoice: Invoice, pngBlob: Blob) => void;
}

const STAGE_LABELS = [
  'Awaiting Deposit',
  'In Preparation',
  'Awaiting Final Payment',
  'Delivered',
] as const;

export function InvoicePreview({
  invoice,
  customEmblemSvg,
  discordWebhookUrl,
  authToken,
  onOpenWebhookSettings,
  onNotify,
  onExportDoc,
  onSavePngToDrive,
}: InvoicePreviewProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [emblemFailed, setEmblemFailed] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [sendingDiscord, setSendingDiscord] = useState(false);
  const [copied, setCopied] = useState(false);

  const { total, firstPayment, finalPayment } = calculateInvoiceTotals(invoice.items);
  const statusBadge = getInvoiceStatusBadge(invoice.payment);
  const stage = getInvoiceStage(invoice.payment);
  const stageIdx = getStageIndex(stage);

  const sanitizedCustomSvg = customEmblemSvg
    ? DOMPurify.sanitize(customEmblemSvg, { USE_PROFILES: { svg: true } })
    : null;

  const capturePngDataUrl = async () => {
    if (!cardRef.current) throw new Error('Invoice preview not ready.');
    return toPng(cardRef.current, {
      cacheBust: true,
      pixelRatio: 2,
      backgroundColor: '#09070F',
    });
  };

  const handleDownloadPng = async () => {
    try {
      setExportingPng(true);
      const dataUrl = await capturePngDataUrl();
      const link = document.createElement('a');
      const safeCustomer = (invoice.customerName || 'customer')
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '_');
      link.download = `${invoice.invoiceNumber}_${safeCustomer}.png`;
      link.href = dataUrl;
      link.click();
      onNotify('Invoice PNG downloaded for Discord.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to render invoice PNG.',
        'error',
      );
    } finally {
      setExportingPng(false);
    }
  };

  const handleSaveToDrive = async () => {
    try {
      setExportingPng(true);
      const dataUrl = await capturePngDataUrl();
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      onSavePngToDrive(invoice, blob);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to prepare PNG for Google Drive.',
        'error',
      );
    } finally {
      setExportingPng(false);
    }
  };

  const handleCopyDiscordText = async () => {
    try {
      const markdown = buildDiscordMarkdown(invoice);
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      onNotify('Discord Markdown invoice copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Clipboard access blocked. Please copy from a secure context.', 'error');
    }
  };

  const handleSendToDiscord = async () => {
    if (!discordWebhookUrl.trim()) {
      onNotify('Add your Discord webhook URL in Settings to post invoices directly.', 'error');
      onOpenWebhookSettings();
      return;
    }

    try {
      setSendingDiscord(true);
      const markdown = buildDiscordMarkdown(invoice);
      const res = await fetch('/api/discord/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          webhookUrl: discordWebhookUrl,
          username: SHOP_NAME,
          content: markdown,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to post invoice to Discord.');
      onNotify(`Posted ${invoice.invoiceNumber} to your Discord channel.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to send invoice to Discord.',
        'error',
      );
    } finally {
      setSendingDiscord(false);
    }
  };

  const statusBadgeStyle =
    statusBadge === 'Delivered'
      ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
      : statusBadge === 'Paid in Full'
        ? 'border-[#F5B942]/50 bg-[#F5B942]/15 text-[#FCD34D]'
        : statusBadge === 'Deposit Paid'
          ? 'border-[#A855F7]/50 bg-[#A855F7]/15 text-[#D8B4FE]'
          : 'border-rose-500/45 bg-rose-500/15 text-rose-300';

  return (
    <div className="space-y-4">
      {/* Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2B2145] bg-[#120E1E] p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={exportingPng}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#A855F7] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9333EA] disabled:opacity-50 whitespace-nowrap"
          >
            {exportingPng ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Download as PNG
          </button>

          <button
            type="button"
            onClick={handleCopyDiscordText}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#F5B942]/45 bg-[#F5B942]/10 px-3.5 py-2 text-xs font-semibold text-[#FCD34D] transition-colors hover:bg-[#F5B942]/20 whitespace-nowrap"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied Markdown' : 'Copy as text'}
          </button>

          <button
            type="button"
            onClick={handleSendToDiscord}
            disabled={sendingDiscord}
            title={
              discordWebhookUrl
                ? 'Post formatted invoice markdown to your configured Discord channel'
                : 'Configure a Discord webhook URL in Settings'
            }
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#5865F2]/60 bg-[#5865F2]/20 px-3.5 py-2 text-xs font-semibold text-[#D6DAFF] transition-colors hover:bg-[#5865F2]/35 disabled:opacity-50 whitespace-nowrap"
          >
            {sendingDiscord ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {sendingDiscord ? 'Sending...' : 'Send to Discord'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onExportDoc(invoice)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2B2145] bg-[#1A142B] px-3 py-1.5 text-xs font-medium text-[#F4F1FA] transition-colors hover:border-[#A855F7] whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5 text-[#C084FC]" />
            Google Doc
          </button>
          <button
            type="button"
            onClick={handleSaveToDrive}
            disabled={exportingPng}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2B2145] bg-[#1A142B] px-3 py-1.5 text-xs font-medium text-[#F4F1FA] transition-colors hover:border-[#A855F7] disabled:opacity-50 whitespace-nowrap"
          >
            <HardDriveUpload className="h-3.5 w-3.5 text-[#F5B942]" />
            Save PNG to Drive
          </button>
        </div>
      </div>

      {/* Styled Invoice Preview Card (Export Target) */}
      <div
        ref={cardRef}
        className="overflow-hidden rounded-xl border border-[#3B2A66] bg-[#0D0917] p-6 text-[#F4F1FA] shadow-2xl sm:p-7"
      >
        {/* Top Enchanting Accent Line */}
        <div className="mb-6 h-1 w-full rounded-full bg-gradient-to-r from-[#A855F7] via-[#F5B942] to-[#A855F7]" />

        {/* Shop Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#2B2145] pb-5">
          <div className="flex items-center gap-3.5">
            {sanitizedCustomSvg ? (
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#F5B942]/40 bg-[#09070F] p-1 [&>svg]:h-full [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: sanitizedCustomSvg }}
              />
            ) : !emblemFailed ? (
              <img
                src={SHOP_EMBLEM_SRC}
                alt="Panda/Raven's Shop crest"
                referrerPolicy="no-referrer"
                onError={() => setEmblemFailed(true)}
                className="h-14 w-14 shrink-0 rounded-lg border border-[#F5B942]/40 object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[#F5B942]/40 bg-[#1A142B]">
                <Crown className="h-7 w-7 text-[#F5B942]" />
              </div>
            )}

            <div>
              <div className="flex items-center gap-2">
                <Crown className="h-5 w-5 shrink-0 text-[#F5B942]" />
                <h3 className="font-pixel text-base tracking-wide text-[#F4F1FA] sm:text-lg">
                  {SHOP_NAME}
                </h3>
              </div>
              <p className="mt-1 text-xs text-[#9E94B8]">
                Official Order Invoice · Minecraft Gear &amp; Supplies
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <div className="font-mono text-base font-bold text-[#C084FC] tabular-nums">
              {invoice.invoiceNumber}
            </div>
            <div className="mt-0.5 font-mono text-xs text-[#9E94B8] tabular-nums">
              Date: {invoice.date}
            </div>
            <div className="mt-2">
              <span
                className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeStyle}`}
              >
                {statusBadge}
              </span>
            </div>
          </div>
        </div>

        {/* Customer & Stage Row */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-b border-[#2B2145] pb-5 sm:grid-cols-2">
          <div>
            <div className="text-xs font-medium text-[#9E94B8]">Billed To (IGN)</div>
            <div className="mt-1 text-base font-semibold text-[#F4F1FA]">
              {invoice.customerName.trim() || 'Customer IGN not set'}
            </div>
            {invoice.notes.trim() && (
              <p className="mt-1.5 text-xs leading-relaxed text-[#B9B0D0]">
                {invoice.notes.trim()}
              </p>
            )}
          </div>

          <div className="sm:text-right">
            <div className="text-xs font-medium text-[#9E94B8]">Order Progress</div>
            <div className="mt-1 text-sm font-semibold text-[#D8B4FE]">{stage}</div>
            <div className="mt-2 flex gap-1 sm:justify-end">
              {STAGE_LABELS.map((label, idx) => (
                <div
                  key={label}
                  title={label}
                  className={`h-1.5 w-10 rounded-full ${
                    idx <= stageIdx
                      ? idx === 3
                        ? 'bg-emerald-400'
                        : 'bg-[#A855F7]'
                      : 'bg-[#251C3D]'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Itemized Table */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#2B2145] text-xs text-[#9E94B8]">
                <th className="py-2 pr-3 font-medium">Item</th>
                <th className="px-2 py-2 text-right font-medium">Qty</th>
                <th className="px-2 py-2 text-right font-medium">Unit Price</th>
                <th className="py-2 pl-2 text-right font-medium">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D1631]">
              {invoice.items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-xs text-[#9E94B8]">
                    Add items from the catalog to populate this invoice.
                  </td>
                </tr>
              ) : (
                invoice.items.map((item) => {
                  const sub = item.quantity * item.unitPrice;
                  return (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-3 font-medium text-[#F4F1FA]">
                        {item.name.trim() || 'Custom Item'}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono text-xs text-[#D1C9E6] tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono text-xs text-[#D1C9E6] tabular-nums">
                        {formatFullCurrency(item.unitPrice)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono text-xs font-semibold text-[#F4F1FA] tabular-nums">
                        <div>{formatFullCurrency(sub)}</div>
                        <div className="text-[11px] font-normal text-[#9E94B8]">
                          {formatShortCurrency(sub)}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Totals & 50/50 Breakdown */}
        <div className="mt-5 rounded-lg border border-[#2B2145] bg-[#140F24] p-4">
          <div className="flex items-baseline justify-between border-b border-[#2B2145] pb-3">
            <span className="text-sm font-semibold text-[#F4F1FA]">Total Due</span>
            <div className="text-right">
              <span className="font-mono text-xl font-bold text-[#F5B942] tabular-nums">
                {formatFullCurrency(total)}
              </span>
              <span className="ml-2 font-mono text-xs font-semibold text-[#C084FC] tabular-nums">
                ({formatShortCurrency(total)})
              </span>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-md bg-[#0D0917] px-3 py-2.5">
              <div>
                <div className="text-xs text-[#9E94B8]">First Payment (50%)</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#F4F1FA] tabular-nums">
                  {formatFullCurrency(firstPayment)}{' '}
                  <span className="text-xs text-[#F5B942]">({formatShortCurrency(firstPayment)})</span>
                </div>
              </div>
              <span
                className={`text-xs font-semibold ${
                  invoice.payment.depositPaid ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {invoice.payment.depositPaid ? 'Paid' : 'Due'}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-md bg-[#0D0917] px-3 py-2.5">
              <div>
                <div className="text-xs text-[#9E94B8]">Final Payment (50%)</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#F4F1FA] tabular-nums">
                  {formatFullCurrency(finalPayment)}{' '}
                  <span className="text-xs text-[#F5B942]">({formatShortCurrency(finalPayment)})</span>
                </div>
              </div>
              <span
                className={`text-xs font-semibold ${
                  invoice.payment.finalPaid ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {invoice.payment.finalPaid ? 'Paid' : 'Due'}
              </span>
            </div>
          </div>
        </div>

        {/* Important Terms */}
        <div className="mt-5 border-t border-[#2B2145] pt-4">
          <div className="font-pixel text-xs tracking-wide text-[#F5B942]">Important Terms</div>
          <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[#B9B0D0]">
            {IMPORTANT_TERMS.map((term) => (
              <li key={term} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A855F7]" />
                <span>{term}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
