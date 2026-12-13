import { useRef, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  Globe,
  Loader2,
  Plus,
  Scale,
  Search,
  Upload,
  Zap,
} from 'lucide-react';
import {
  CatalogItem,
  Invoice,
  InvoiceLineItem,
  calculateInvoiceTotals,
  createId,
  formatFullCurrency,
  formatShortCurrency,
  getInvoiceStage,
  getInvoiceStatusBadge,
} from '../types/shop';

interface AIStudioProps {
  catalog: CatalogItem[];
  invoices: Invoice[];
  activeInvoice: Invoice;
  authToken: string;
  onApplyParsedOrder: (payload: {
    customerName?: string;
    notes?: string;
    items: InvoiceLineItem[];
  }) => void;
  onOpenInvoiceById: (id: string) => void;
  onAddCatalogItemToInvoice: (catalogItemId: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

type SubTool = 'parser' | 'files' | 'research' | 'intelligence';

interface ParsedOrderResult {
  customerName: string;
  notes: string;
  items: Array<{
    catalogItemId?: string;
    name: string;
    quantity: number;
    unitPrice: number;
    isCustom: boolean;
  }>;
}

interface FileAnalysisResult {
  summary: string;
  keyPoints: string[];
  extractedItems: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    isCustom: boolean;
  }>;
}

interface ResearchResult {
  answer: string;
  sources: Array<{ title: string; uri: string }>;
}

interface EmbedResult {
  id: string;
  kind: 'catalog' | 'invoice';
  title: string;
  snippet: string;
  similarity: number;
}

interface DecisionAnswers {
  requires_extra_lead_time?: { type: 'noul'; noul: number; confidence: number };
  high_deposit_priority?: { type: 'noul'; noul: number; confidence: number };
  fulfillment_lane?: {
    type: 'choice';
    choice: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  complexity_rubric?: {
    type: 'score';
    score: number;
    confidence: number;
    legend: Record<string, string>;
    probabilities: Record<string, number>;
  };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function inferMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xlsx'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.pptx'))
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'application/octet-stream';
}

export function AIStudio({
  catalog,
  invoices,
  activeInvoice,
  authToken,
  onApplyParsedOrder,
  onOpenInvoiceById,
  onAddCatalogItemToInvoice,
  onNotify,
}: AIStudioProps) {
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`,
  };
  const [subTool, setSubTool] = useState<SubTool>('parser');

  // 1. Quick Parser state
  const [dmText, setDmText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ParsedOrderResult | null>(null);

  // 2. File / Media Analyzer state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePrompt, setFilePrompt] = useState('');
  const [analyzingFile, setAnalyzingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileResult, setFileResult] = useState<FileAnalysisResult | null>(null);

  // 3. Research & Strategy state
  const [researchQuery, setResearchQuery] = useState('');
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [researching, setResearching] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchResult, setResearchResult] = useState<ResearchResult | null>(null);

  // 4. Semantic Search + Decisions state
  const [embedQuery, setEmbedQuery] = useState('');
  const [embedImage, setEmbedImage] = useState<File | null>(null);
  const [searchingEmbed, setSearchingEmbed] = useState(false);
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [embedResults, setEmbedResults] = useState<EmbedResult[]>([]);

  const [scoring, setScoring] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<DecisionAnswers | null>(null);

  const handleParseOrder = async () => {
    if (!dmText.trim()) return;
    setParsing(true);
    setParseError(null);
    try {
      const res = await fetch('/api/ai/quick-parse', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ message: dmText, catalog }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Order parsing failed.');
      setParseResult(data);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Order parsing failed.');
    } finally {
      setParsing(false);
    }
  };

  const applyItems = (
    rawItems: Array<{
      catalogItemId?: string;
      name: string;
      quantity: number;
      unitPrice: number;
      isCustom: boolean;
    }>,
    customerName?: string,
    notes?: string,
  ) => {
    const mapped: InvoiceLineItem[] = rawItems.map((item) => {
      const cat = catalog.find(
        (c) =>
          (item.catalogItemId && c.id === item.catalogItemId) ||
          c.name.toLowerCase() === item.name.toLowerCase(),
      );
      return {
        id: createId('ai'),
        catalogItemId: cat?.id,
        name: cat ? cat.name : item.name,
        quantity: Math.max(1, Math.round(item.quantity || 1)),
        unitPrice: Math.max(0, Math.round(item.unitPrice || cat?.defaultPrice || 0)),
        unitLabel: cat?.unitLabel || 'each',
        isCustom: !cat,
        minPrice: cat?.minPrice,
        maxPrice: cat?.maxPrice,
      };
    });
    onApplyParsedOrder({ customerName, notes, items: mapped });
    onNotify(`Added ${mapped.length} item(s) to ${activeInvoice.invoiceNumber}.`);
  };

  const handleAnalyzeFile = async () => {
    if (!selectedFile) return;
    setAnalyzingFile(true);
    setFileError(null);
    try {
      const base64 = await fileToBase64(selectedFile);
      const mimeType = inferMimeType(selectedFile);
      const res = await fetch('/api/ai/analyze-file', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          fileData: base64,
          mimeType,
          fileName: selectedFile.name,
          prompt: filePrompt,
          catalog,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'File analysis failed.');
      setFileResult(data);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'File analysis failed.');
    } finally {
      setAnalyzingFile(false);
    }
  };

  const handleResearch = async () => {
    if (!researchQuery.trim()) return;
    setResearching(true);
    setResearchError(null);
    try {
      const { total } = calculateInvoiceTotals(activeInvoice.items);
      const catalogSummary = catalog
        .map((c) => `- ${c.name}: ${formatFullCurrency(c.defaultPrice)} (${c.unitLabel})`)
        .join('\n');
      const activeInvoiceSummary =
        activeInvoice.items.length > 0
          ? `Invoice ${activeInvoice.invoiceNumber} for ${activeInvoice.customerName || 'TBD'} — Total ${formatFullCurrency(total)}: ${activeInvoice.items
              .map((i) => `${i.name} x${i.quantity}`)
              .join(', ')}`
          : 'No items in current draft.';

      const res = await fetch('/api/ai/research', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          query: researchQuery,
          useSearch: useWebSearch,
          catalogSummary,
          activeInvoiceSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Research request failed.');
      setResearchResult(data);
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : 'Research request failed.');
    } finally {
      setResearching(false);
    }
  };

  const handleSemanticSearch = async () => {
    if (!embedQuery.trim() && !embedImage) return;
    setSearchingEmbed(true);
    setEmbedError(null);
    try {
      const documents = [
        ...catalog.map((c) => ({
          id: c.id,
          kind: 'catalog' as const,
          title: c.name,
          text: `${c.name} — ${formatFullCurrency(c.defaultPrice)} (${formatShortCurrency(c.defaultPrice)}) ${c.unitLabel}`,
        })),
        ...invoices.map((inv) => {
          const { total } = calculateInvoiceTotals(inv.items);
          return {
            id: inv.id,
            kind: 'invoice' as const,
            title: `${inv.invoiceNumber} · ${inv.customerName || 'Customer'}`,
            text: `Invoice ${inv.invoiceNumber} for ${inv.customerName || 'Customer'} (${getInvoiceStatusBadge(inv.payment)}, ${formatShortCurrency(total)}): ${inv.items
              .map((i) => `${i.name} x${i.quantity}`)
              .join(', ')}. Notes: ${inv.notes}`,
          };
        }),
      ];

      let imageBase64: string | undefined;
      let imageMimeType: string | undefined;
      if (embedImage) {
        imageBase64 = await fileToBase64(embedImage);
        imageMimeType = inferMimeType(embedImage);
      }

      const res = await fetch('/api/ai/embed-search', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          queryText: embedQuery,
          imageBase64,
          imageMimeType,
          documents,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Semantic search failed.');
      setEmbedResults(data.results || []);
    } catch (err) {
      setEmbedError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setSearchingEmbed(false);
    }
  };

  const handleScoreActiveInvoice = async () => {
    setScoring(true);
    setDecisionError(null);
    try {
      const { total, firstPayment, finalPayment } = calculateInvoiceTotals(activeInvoice.items);
      const orderPayload = {
        invoiceNumber: activeInvoice.invoiceNumber,
        customerName: activeInvoice.customerName || 'Unspecified',
        notes: activeInvoice.notes,
        total,
        firstPayment,
        finalPayment,
        status: getInvoiceStatusBadge(activeInvoice.payment),
        stage: getInvoiceStage(activeInvoice.payment),
        paymentFlags: activeInvoice.payment,
        items: activeInvoice.items.map((i) => ({
          name: i.name,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          isCustom: Boolean(i.isCustom),
        })),
      };

      const res = await fetch('/api/ai/decide', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ orderPayload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Order scoring failed.');
      setDecisionResult(data.answers);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Order scoring failed.');
    } finally {
      setScoring(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#2B2145] bg-[#120E1E] p-4">
        <div>
          <h2 className="font-pixel text-base tracking-wide text-[#F4F1FA]">Shop AI Studio</h2>
          <p className="mt-1 text-xs text-[#9E94B8]">
            Fast order parsing, file/media inspection, web-grounded strategy, semantic match, and calibrated order scoring
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#09070F] p-1">
          {(
            [
              { id: 'parser', label: 'Quick Parser', icon: Zap },
              { id: 'files', label: 'Files & Media', icon: FileSearch },
              { id: 'research', label: 'Research & Strategy', icon: Globe },
              { id: 'intelligence', label: 'Match & Score', icon: Scale },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTool(id)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                subTool === id
                  ? 'bg-[#A855F7] text-white'
                  : 'text-[#9E94B8] hover:text-[#F4F1FA]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-Tool 1: Low-Latency Discord DM Order Parser */}
      {subTool === 'parser' && (
        <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[#F4F1FA]">
                Discord Order Message Parser
              </h3>
              <p className="mt-1 text-xs text-[#9E94B8]">
                Paste a buyer&apos;s raw Discord DM to extract IGN, catalog line items, and notes directly into{' '}
                <span className="font-mono text-[#C084FC]">{activeInvoice.invoiceNumber}</span>.
              </p>
            </div>
          </div>

          <textarea
            rows={4}
            value={dmText}
            onChange={(e) => setDmText(e.target.value)}
            placeholder='Example: "Hey! IGN is ShadowFox_MC. Can I get 1 maxed netherite armor set, 2 armor trims (Silence), and 1 elytra at 9.5m? Need it by Friday."'
            className="mt-4 w-full rounded-lg border border-[#2B2145] bg-[#09070F] p-3.5 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                setDmText(
                  'Hey! IGN is EnderKnight99. Ordering 1 Fully Maxed Netherite Armor, 1 Fully Maxed Netherite Tools, 2 Armor Trims (Silence purple), and 1 Elytra for 9.5M. Will send 50% deposit right after invoice!',
                )
              }
              className="text-xs font-medium text-[#C084FC] hover:underline"
            >
              Fill sample Discord order
            </button>

            <button
              type="button"
              onClick={handleParseOrder}
              disabled={parsing || !dmText.trim()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#A855F7] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9333EA] disabled:opacity-50"
            >
              {parsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
              {parsing ? 'Parsing...' : 'Extract Line Items'}
            </button>
          </div>

          {parseError && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {parseError}
            </div>
          )}

          {parseResult && (
            <div className="mt-5 rounded-lg border border-[#2B2145] bg-[#09070F] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2B2145] pb-3">
                <div className="text-sm">
                  <span className="text-[#9E94B8]">Customer IGN: </span>
                  <span className="font-semibold text-[#F4F1FA]">
                    {parseResult.customerName || 'Not specified'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    applyItems(
                      parseResult.items,
                      parseResult.customerName || undefined,
                      parseResult.notes || undefined,
                    )
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#F5B942] px-3.5 py-1.5 text-xs font-bold text-[#09070F] transition-colors hover:bg-[#FCD34D]"
                >
                  <Plus className="h-4 w-4" />
                  Apply to Active Invoice
                </button>
              </div>

              {parseResult.notes && (
                <p className="mt-3 text-xs text-[#B9B0D0]">
                  <span className="font-semibold text-[#F4F1FA]">Extracted Notes: </span>
                  {parseResult.notes}
                </p>
              )}

              <ul className="mt-3 divide-y divide-[#1D1631]">
                {parseResult.items.map((item, idx) => (
                  <li
                    key={`${item.name}-${idx}`}
                    className="flex items-center justify-between gap-4 py-2 text-sm"
                  >
                    <div>
                      <span className="font-medium text-[#F4F1FA]">{item.name}</span>
                      <span className="ml-2 text-xs text-[#9E94B8]">
                        × {item.quantity} {item.isCustom ? '· Custom' : '· Catalog match'}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#F5B942] tabular-nums">
                      {formatFullCurrency(item.unitPrice * item.quantity)} (
                      {formatShortCurrency(item.unitPrice * item.quantity)})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Sub-Tool 2: Documents, Images & Video Analyzer */}
      {subTool === 'files' && (
        <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
          <h3 className="text-base font-semibold text-[#F4F1FA]">
            Document, Screenshot &amp; Video Analyzer
          </h3>
          <p className="mt-1 text-xs text-[#9E94B8]">
            Upload clan order sheets (.pdf, .docx, .xlsx, .pptx), Minecraft inventory screenshots, or short chest/trade videos to summarize and pull items straight into your invoice.
          </p>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-dashed border-[#4D3B78] bg-[#09070F] px-4 py-2 text-sm font-medium text-[#F4F1FA] transition-colors hover:border-[#A855F7]"
            >
              <Upload className="h-4 w-4 text-[#C084FC]" />
              {selectedFile ? selectedFile.name : 'Choose PDF, Office Doc, Image, or Video'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.xlsx,.pptx,image/*,video/*"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="hidden"
            />

            <input
              type="text"
              value={filePrompt}
              onChange={(e) => setFilePrompt(e.target.value)}
              placeholder="Optional question (e.g. Count all netherite gear and books shown)..."
              className="min-h-[42px] flex-1 rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
            />

            <button
              type="button"
              onClick={handleAnalyzeFile}
              disabled={analyzingFile || !selectedFile}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#A855F7] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9333EA] disabled:opacity-50 whitespace-nowrap"
            >
              {analyzingFile ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileSearch className="h-4 w-4" />
              )}
              {analyzingFile ? 'Analyzing...' : 'Analyze File'}
            </button>
          </div>

          {fileError && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {fileError}
            </div>
          )}

          {fileResult && (
            <div className="mt-5 space-y-4 rounded-lg border border-[#2B2145] bg-[#09070F] p-5">
              <div>
                <h4 className="text-xs font-semibold text-[#C084FC]">Summary</h4>
                <p className="mt-1.5 text-sm leading-relaxed text-[#F4F1FA]">
                  {fileResult.summary}
                </p>
              </div>

              {fileResult.keyPoints.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-[#C084FC]">Key Points</h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#D1C9E6]">
                    {fileResult.keyPoints.map((pt, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {fileResult.extractedItems.length > 0 && (
                <div className="border-t border-[#2B2145] pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <h4 className="text-xs font-semibold text-[#F5B942]">
                      Extracted Invoice Items ({fileResult.extractedItems.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() => applyItems(fileResult.extractedItems)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#F5B942] px-3 py-1.5 text-xs font-bold text-[#09070F] hover:bg-[#FCD34D]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Items to Invoice
                    </button>
                  </div>
                  <ul className="mt-2 divide-y divide-[#1D1631]">
                    {fileResult.extractedItems.map((it, i) => (
                      <li
                        key={i}
                        className="flex items-center justify-between py-2 text-xs text-[#F4F1FA]"
                      >
                        <span>
                          {it.name} × {it.quantity}
                        </span>
                        <span className="font-mono text-[#F5B942] tabular-nums">
                          {formatFullCurrency(it.unitPrice)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Sub-Tool 3: High-Thinking Strategy & Web-Grounded Research */}
      {subTool === 'research' && (
        <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[#F4F1FA]">
                Shop Economy Advisor &amp; Web Research
              </h3>
              <p className="mt-1 text-xs text-[#9E94B8]">
                High-thinking bundle pricing advice and up-to-date Minecraft mechanics/economy research backed by Google Search citations.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#D1C9E6]">
              <input
                type="checkbox"
                checked={useWebSearch}
                onChange={(e) => setUseWebSearch(e.target.checked)}
                className="h-4 w-4 rounded accent-[#A855F7]"
              />
              Enable Google Search grounding
            </label>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={researchQuery}
              onChange={(e) => setResearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleResearch();
              }}
              placeholder="e.g. Best maxed PvP armor enchant combos in Minecraft 1.21 and fair bundle discount for 3 clan sets"
              className="min-h-[42px] flex-1 rounded-lg border border-[#2B2145] bg-[#09070F] px-3.5 py-2 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleResearch}
              disabled={researching || !researchQuery.trim()}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#A855F7] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9333EA] disabled:opacity-50 whitespace-nowrap"
            >
              {researching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Brain className="h-4 w-4" />
              )}
              {researching ? 'Researching...' : 'Run Analysis'}
            </button>
          </div>

          {researchError && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {researchError}
            </div>
          )}

          {researchResult && (
            <div className="mt-5 space-y-4 rounded-lg border border-[#2B2145] bg-[#09070F] p-5">
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#E6E0F5]">
                {researchResult.answer}
              </div>

              {researchResult.sources.length > 0 && (
                <div className="border-t border-[#2B2145] pt-4">
                  <div className="text-xs font-semibold text-[#F5B942]">Web Sources</div>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {researchResult.sources.map((src, i) => (
                      <li key={i}>
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#2B2145] bg-[#120E1E] px-2.5 py-1.5 text-xs text-[#C084FC] transition-colors hover:border-[#A855F7] hover:text-white"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="max-w-[240px] truncate">{src.title}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Sub-Tool 4: Semantic Search (gemini-embedding-2) + Calibrated Decisions (gemini-decision-1) */}
      {subTool === 'intelligence' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Semantic Search & Match */}
          <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
            <h3 className="text-base font-semibold text-[#F4F1FA]">
              Smart Semantic Search &amp; Match
            </h3>
            <p className="mt-1 text-xs text-[#9E94B8]">
              Search across your catalog and saved invoice history by meaning or reference screenshot using multimodal embeddings.
            </p>

            <div className="mt-4 space-y-3">
              <input
                type="text"
                value={embedQuery}
                onChange={(e) => setEmbedQuery(e.target.value)}
                placeholder="e.g. flying wings end raid kit or purple enchanted armor..."
                className="min-h-[40px] w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#9E94B8] hover:text-[#F4F1FA]">
                  <Upload className="h-3.5 w-3.5 text-[#C084FC]" />
                  <span>{embedImage ? embedImage.name : 'Optional: attach reference image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setEmbedImage(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={handleSemanticSearch}
                  disabled={searchingEmbed || (!embedQuery.trim() && !embedImage)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#A855F7] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#9333EA] disabled:opacity-50"
                >
                  {searchingEmbed ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  Match Items &amp; History
                </button>
              </div>
            </div>

            {embedError && (
              <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                {embedError}
              </div>
            )}

            {embedResults.length > 0 && (
              <ul className="mt-4 space-y-2">
                {embedResults.map((res) => (
                  <li
                    key={`${res.kind}-${res.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#2B2145] bg-[#09070F] p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium text-[#F4F1FA]">
                        <span className="truncate">{res.title}</span>
                        <span className="font-mono text-xs text-[#F5B942] tabular-nums">
                          {res.similarity.toFixed(1)}%
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#9E94B8]">
                        {res.kind === 'catalog' ? 'Catalog' : 'Saved Invoice'} · {res.snippet}
                      </p>
                    </div>
                    {res.kind === 'catalog' ? (
                      <button
                        type="button"
                        onClick={() => onAddCatalogItemToInvoice(res.id)}
                        className="shrink-0 rounded-md border border-[#2B2145] bg-[#120E1E] px-2.5 py-1.5 text-xs font-medium text-[#D8B4FE] hover:border-[#A855F7]"
                      >
                        Add
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenInvoiceById(res.id)}
                        className="shrink-0 rounded-md border border-[#2B2145] bg-[#120E1E] px-2.5 py-1.5 text-xs font-medium text-[#FCD34D] hover:border-[#F5B942]"
                      >
                        Open
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Calibrated Order Scoring (Decisions API) */}
          <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#F4F1FA]">
                  Calibrated Order Risk &amp; Routing
                </h3>
                <p className="mt-1 text-xs text-[#9E94B8]">
                  Evaluate active invoice{' '}
                  <span className="font-mono text-[#C084FC]">{activeInvoice.invoiceNumber}</span>{' '}
                  for lead-time risk, deposit priority, fulfillment lane, and complexity rubric.
                </p>
              </div>
              <button
                type="button"
                onClick={handleScoreActiveInvoice}
                disabled={scoring}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-[#F5B942] px-3.5 py-1.5 text-xs font-bold text-[#09070F] transition-colors hover:bg-[#FCD34D] disabled:opacity-50 whitespace-nowrap"
              >
                {scoring ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scale className="h-3.5 w-3.5" />}
                Score Invoice
              </button>
            </div>

            {decisionError && (
              <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                {decisionError}
              </div>
            )}

            {!decisionResult ? (
              <div className="mt-5 rounded-lg border border-dashed border-[#2B2145] bg-[#09070F]/60 px-4 py-8 text-center text-xs text-[#9E94B8]">
                Click &ldquo;Score Invoice&rdquo; to evaluate calibrated probabilities for the currently open invoice.
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {decisionResult.requires_extra_lead_time && (
                  <div className="rounded-lg border border-[#2B2145] bg-[#09070F] p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#F4F1FA]">Extended Custom Lead Time</span>
                      <span className="font-mono font-semibold text-[#C084FC] tabular-nums">
                        {Math.round(decisionResult.requires_extra_lead_time.noul * 100)}% likely ·{' '}
                        {Math.round(decisionResult.requires_extra_lead_time.confidence * 100)}% conf
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#1D1631]">
                      <div
                        className="h-full rounded-full bg-[#A855F7]"
                        style={{
                          width: `${Math.round(decisionResult.requires_extra_lead_time.noul * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {decisionResult.high_deposit_priority && (
                  <div className="rounded-lg border border-[#2B2145] bg-[#09070F] p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#F4F1FA]">Strict 50% Deposit Priority</span>
                      <span className="font-mono font-semibold text-[#F5B942] tabular-nums">
                        {Math.round(decisionResult.high_deposit_priority.noul * 100)}% priority ·{' '}
                        {Math.round(decisionResult.high_deposit_priority.confidence * 100)}% conf
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#1D1631]">
                      <div
                        className="h-full rounded-full bg-[#F5B942]"
                        style={{
                          width: `${Math.round(decisionResult.high_deposit_priority.noul * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {decisionResult.fulfillment_lane && (
                  <div className="rounded-lg border border-[#2B2145] bg-[#09070F] p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#F4F1FA]">Recommended Fulfillment Queue</span>
                      <span className="font-mono font-semibold text-emerald-400">
                        {decisionResult.fulfillment_lane.choice.replace(/_/g, ' ')} (
                        {Math.round(decisionResult.fulfillment_lane.confidence * 100)}%)
                      </span>
                    </div>
                  </div>
                )}

                {decisionResult.complexity_rubric && (
                  <div className="rounded-lg border border-[#2B2145] bg-[#09070F] p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#F4F1FA]">Order Complexity Rubric</span>
                      <span className="font-mono font-semibold text-[#D8B4FE] tabular-nums">
                        {decisionResult.complexity_rubric.score.toFixed(2)} / 3.00
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-[#9E94B8]">
                      {
                        decisionResult.complexity_rubric.legend[
                          String(Math.round(decisionResult.complexity_rubric.score))
                        ]
                      }
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
