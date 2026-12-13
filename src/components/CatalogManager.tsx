import { useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import {
  CatalogItem,
  SHOP_BANNER_SRC,
  SHOP_NAME,
  createId,
  formatFullCurrency,
  formatPriceRangeHint,
  formatShortCurrency,
} from '../types/shop';
import { isValidDiscordWebhookUrl } from '../utils/storage';

interface CatalogManagerProps {
  catalog: CatalogItem[];
  discordWebhookUrl: string;
  authToken: string;
  onChangeCatalog: (next: CatalogItem[]) => void;
  onSaveDiscordWebhookUrl: (url: string) => void;
  onRequestResetCatalog: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function CatalogManager({
  catalog,
  discordWebhookUrl,
  authToken,
  onChangeCatalog,
  onSaveDiscordWebhookUrl,
  onRequestResetCatalog,
  onNotify,
}: CatalogManagerProps) {
  const [bannerError, setBannerError] = useState(false);
  const [webhookInput, setWebhookInput] = useState(discordWebhookUrl);
  const [showWebhookUrl, setShowWebhookUrl] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);

  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('1000000');
  const [newUnit, setNewUnit] = useState('each');
  const [newMin, setNewMin] = useState('');
  const [newMax, setNewMax] = useState('');

  const trimmedWebhook = webhookInput.trim();
  const webhookInvalid = trimmedWebhook.length > 0 && !isValidDiscordWebhookUrl(trimmedWebhook);

  const handleSaveWebhook = (e: React.FormEvent) => {
    e.preventDefault();
    if (trimmedWebhook && !isValidDiscordWebhookUrl(trimmedWebhook)) {
      onNotify(
        'Please enter a valid Discord webhook URL (https://discord.com/api/webhooks/...).',
        'error',
      );
      return;
    }
    onSaveDiscordWebhookUrl(trimmedWebhook);
    onNotify(
      trimmedWebhook
        ? 'Discord webhook URL saved to browser storage.'
        : 'Discord webhook URL cleared.',
    );
  };

  const handleTestWebhook = async () => {
    const targetUrl = trimmedWebhook || discordWebhookUrl;
    if (!targetUrl || !isValidDiscordWebhookUrl(targetUrl)) {
      onNotify('Enter a valid Discord webhook URL before sending a test.', 'error');
      return;
    }
    setTestingWebhook(true);
    try {
      const res = await fetch('/api/discord/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          webhookUrl: targetUrl,
          username: SHOP_NAME,
          content: `## 👑 ${SHOP_NAME} — Webhook Connected\nTest message successful! Invoices sent from the preview panel will post directly to this channel.`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Webhook test failed.');
      if (targetUrl !== discordWebhookUrl) {
        onSaveDiscordWebhookUrl(targetUrl);
      }
      onNotify('Test message posted to your Discord channel.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to reach Discord webhook.', 'error');
    } finally {
      setTestingWebhook(false);
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const price = Math.max(0, Number(newPrice) || 0);
    const min = newMin.trim() ? Math.max(0, Number(newMin) || 0) : undefined;
    const max = newMax.trim() ? Math.max(0, Number(newMax) || 0) : undefined;

    const item: CatalogItem = {
      id: createId('cat'),
      name: newName.trim(),
      defaultPrice: price,
      unitLabel: newUnit.trim() || 'each',
      ...(typeof min === 'number' && typeof max === 'number' && max > min
        ? { minPrice: min, maxPrice: max }
        : {}),
    };

    onChangeCatalog([...catalog, item]);
    setNewName('');
    setNewPrice('1000000');
    setNewUnit('each');
    setNewMin('');
    setNewMax('');
  };

  const updateItem = (id: string, patch: Partial<CatalogItem>) => {
    onChangeCatalog(catalog.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeItem = (id: string) => {
    onChangeCatalog(catalog.filter((item) => item.id !== id));
  };

  return (
    <div className="space-y-6">
      {/* Shop Settings & Catalog Hero Strip */}
      <div className="relative overflow-hidden rounded-xl border border-[#2B2145] bg-[#120E1E]">
        {!bannerError ? (
          <img
            src={SHOP_BANNER_SRC}
            alt="End-dimension enchanting table sanctum"
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
            className="h-44 w-full object-cover object-center opacity-55 sm:h-48"
          />
        ) : (
          <div className="h-44 w-full bg-gradient-to-r from-[#120E1E] via-[#231542] to-[#120E1E] sm:h-48" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#09070F] via-[#09070F]/70 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-4 p-6">
          <div>
            <h2 className="font-pixel text-lg tracking-wide text-[#F4F1FA] sm:text-xl">
              Shop Settings &amp; Price Catalog
            </h2>
            <p className="mt-1 text-sm text-[#D1C9E6]">
              Configure Discord channel posting and customize default item prices. Saved locally in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestResetCatalog}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[#2B2145] bg-[#120E1E]/90 px-3.5 py-2 text-xs font-medium text-[#F4F1FA] transition-colors hover:border-[#F5B942] hover:text-[#FCD34D] whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Catalog Defaults
          </button>
        </div>
      </div>

      {/* Discord Webhook Integration Panel */}
      <form
        onSubmit={handleSaveWebhook}
        className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#F4F1FA]">Discord Webhook Integration</h3>
            <p className="mt-1 text-xs text-[#9E94B8]">
              Save a channel webhook URL to enable one-click &ldquo;Send to Discord&rdquo; directly from the invoice preview.
            </p>
          </div>
          <span
            className={`text-xs font-medium ${
              discordWebhookUrl ? 'text-emerald-400' : 'text-[#9E94B8]'
            }`}
          >
            {discordWebhookUrl ? 'Webhook configured' : 'Not configured'}
          </span>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <label htmlFor="discord-webhook-url" className="sr-only">
              Discord Webhook URL
            </label>
            <input
              id="discord-webhook-url"
              type={showWebhookUrl ? 'url' : 'password'}
              value={webhookInput}
              onChange={(e) => setWebhookInput(e.target.value)}
              placeholder="https://discord.com/api/webhooks/123456789012345678/..."
              className={`min-h-[42px] w-full rounded-lg border bg-[#09070F] py-2 pr-10 pl-3.5 font-mono text-xs text-[#F4F1FA] placeholder:text-[#685E82] focus:outline-none ${
                webhookInvalid
                  ? 'border-rose-500/70 focus:border-rose-400'
                  : 'border-[#2B2145] focus:border-[#A855F7]'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowWebhookUrl((v) => !v)}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#9E94B8] hover:text-white"
              aria-label={showWebhookUrl ? 'Hide webhook URL' : 'Show webhook URL'}
            >
              {showWebhookUrl ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={webhookInvalid}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#A855F7] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9333EA] disabled:opacity-50 whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              Save Webhook
            </button>
            <button
              type="button"
              onClick={handleTestWebhook}
              disabled={testingWebhook || !trimmedWebhook || webhookInvalid}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#F5B942]/45 bg-[#F5B942]/10 px-3.5 py-2 text-xs font-semibold text-[#FCD34D] transition-colors hover:bg-[#F5B942]/20 disabled:opacity-40 whitespace-nowrap"
            >
              {testingWebhook ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Send Test
            </button>
            {(discordWebhookUrl || webhookInput) && (
              <button
                type="button"
                onClick={() => {
                  setWebhookInput('');
                  onSaveDiscordWebhookUrl('');
                  onNotify('Discord webhook URL cleared.');
                }}
                className="inline-flex min-h-[42px] items-center rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-xs font-medium text-[#9E94B8] transition-colors hover:border-rose-500/50 hover:text-rose-300 whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {webhookInvalid && (
          <p className="mt-2 text-xs text-rose-300">
            Must be a valid HTTPS Discord webhook URL matching{' '}
            <span className="font-mono">https://discord.com/api/webhooks/&lt;id&gt;/&lt;token&gt;</span>.
          </p>
        )}
      </form>

      {/* Add New Catalog Item */}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6"
      >
        <h3 className="text-sm font-semibold text-[#F4F1FA]">Add New Catalog Item</h3>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label htmlFor="cat-new-name" className="block text-xs text-[#9E94B8]">
              Item Name
            </label>
            <input
              id="cat-new-name"
              type="text"
              required
              placeholder="e.g. Heavy Core / Mace"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="cat-new-price" className="block text-xs text-[#9E94B8]">
              Default Price
            </label>
            <input
              id="cat-new-price"
              type="number"
              min={0}
              required
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-right font-mono text-sm text-[#F4F1FA] tabular-nums focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="cat-new-unit" className="block text-xs text-[#9E94B8]">
              Unit Label
            </label>
            <input
              id="cat-new-unit"
              type="text"
              placeholder="each / per box"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-sm text-[#F4F1FA] focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="cat-new-min" className="block text-xs text-[#9E94B8]">
              Range Min (opt)
            </label>
            <input
              id="cat-new-min"
              type="number"
              min={0}
              placeholder="e.g. 9000000"
              value={newMin}
              onChange={(e) => setNewMin(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-right font-mono text-sm text-[#F4F1FA] placeholder:text-[#685E82] tabular-nums focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="cat-new-max" className="block text-xs text-[#9E94B8]">
              Range Max (opt)
            </label>
            <input
              id="cat-new-max"
              type="number"
              min={0}
              placeholder="e.g. 10000000"
              value={newMax}
              onChange={(e) => setNewMax(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 text-right font-mono text-sm text-[#F4F1FA] placeholder:text-[#685E82] tabular-nums focus:border-[#A855F7] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#A855F7] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9333EA]"
          >
            <Plus className="h-4 w-4" />
            Add Item to Catalog
          </button>
        </div>
      </form>

      {/* Editable Catalog List */}
      <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#F4F1FA]">
            Active Catalog Items ({catalog.length})
          </h3>
          <span className="text-xs text-[#9E94B8]">Changes apply immediately to new line items</span>
        </div>

        <div className="mt-4 space-y-3">
          {catalog.map((item) => {
            const hint = formatPriceRangeHint(item.minPrice, item.maxPrice);
            return (
              <div
                key={item.id}
                className="grid grid-cols-1 gap-3 rounded-lg border border-[#2B2145] bg-[#09070F] p-3.5 sm:grid-cols-12 sm:items-center"
              >
                <div className="sm:col-span-5">
                  <label className="sr-only">Catalog item name</label>
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => updateItem(item.id, { name: e.target.value })}
                    className="w-full rounded-md border border-[#2B2145] bg-[#120E1E] px-3 py-2 text-sm font-medium text-[#F4F1FA] focus:border-[#A855F7] focus:outline-none"
                  />
                  {hint && (
                    <div className="mt-1 text-xs text-[#F5B942]">
                      Range hint: {hint} ({formatFullCurrency(item.minPrice!)} –{' '}
                      {formatFullCurrency(item.maxPrice!)})
                    </div>
                  )}
                </div>

                <div className="sm:col-span-3">
                  <label className="sr-only">Default price</label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={item.defaultPrice}
                    onChange={(e) =>
                      updateItem(item.id, { defaultPrice: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full rounded-md border border-[#2B2145] bg-[#120E1E] px-3 py-2 text-right font-mono text-sm text-[#F4F1FA] tabular-nums focus:border-[#A855F7] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="sr-only">Unit label</label>
                  <input
                    type="text"
                    value={item.unitLabel}
                    onChange={(e) => updateItem(item.id, { unitLabel: e.target.value })}
                    className="w-full rounded-md border border-[#2B2145] bg-[#120E1E] px-3 py-2 text-sm text-[#D1C9E6] focus:border-[#A855F7] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between sm:col-span-2 sm:justify-end sm:gap-3">
                  <span className="font-mono text-xs font-semibold text-[#F5B942] tabular-nums">
                    {formatShortCurrency(item.defaultPrice)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-md text-[#9E94B8] transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
