import { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  Menu,
  Plus,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  CatalogItem,
  DEFAULT_CATALOG,
  Invoice,
  InvoiceLineItem,
  SHOP_NAME,
  createBlankInvoice,
  createId,
  formatInvoiceNumber,
  getTodayDateString,
} from './types/shop';
import {
  buildBackupPayload,
  loadCatalog,
  loadCustomEmblemSvg,
  loadDiscordWebhookUrl,
  loadInvoiceCounter,
  loadInvoices,
  parseBackupJson,
  saveCatalog,
  saveCustomEmblemSvg,
  saveDiscordWebhookUrl,
  saveInvoiceCounter,
  saveInvoices,
} from './utils/storage';
import {
  exportInvoiceToGoogleDoc,
  exportInvoicesToGoogleSheet,
  getWorkspaceAccessToken,
  initWorkspaceAuth,
  signInWithGoogleWorkspace,
  signOutWorkspace,
  uploadFileToGoogleDrive,
} from './utils/workspace';
import { InvoiceForm } from './components/InvoiceForm';
import { InvoicePreview } from './components/InvoicePreview';
import { InvoiceHistory } from './components/InvoiceHistory';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { CatalogManager } from './components/CatalogManager';
import { AIStudio } from './components/AIStudio';
import { SvgLayerStudio } from './components/SvgLayerStudio';
import { WorkspaceBar } from './components/WorkspaceBar';
import { ConfirmModal } from './components/ConfirmModal';
import { LoginPage, ShopAccountUsername } from './components/LoginPage';

type TabId = 'invoice' | 'history' | 'analytics' | 'settings' | 'studio';

interface ToastState {
  message: string;
  tone: 'success' | 'error';
  linkUrl?: string;
  linkLabel?: string;
}

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  action: () => Promise<void> | void;
}

export default function App() {
  const [catalog, setCatalog] = useState<CatalogItem[]>(() => loadCatalog());
  const [invoices, setInvoices] = useState<Invoice[]>(() => loadInvoices());
  const [nextCounter, setNextCounter] = useState<number>(() =>
    loadInvoiceCounter(loadInvoices()),
  );
  const [activeInvoice, setActiveInvoice] = useState<Invoice>(() => {
    const initialInvoices = loadInvoices();
    const counter = loadInvoiceCounter(initialInvoices);
    return createBlankInvoice(counter);
  });
  const [customEmblemSvg, setCustomEmblemSvg] = useState<string | null>(() =>
    loadCustomEmblemSvg(),
  );
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState<string>(() =>
    loadDiscordWebhookUrl(),
  );

  const [shopSession, setShopSession] = useState<{
    username: ShopAccountUsername;
    token: string;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('invoice');
  const [studioMode, setStudioMode] = useState<'ai' | 'svg'>('ai');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Google Workspace auth state (in-memory token only)
  const [workspaceUser, setWorkspaceUser] = useState<User | null>(null);
  const [workspaceConnected, setWorkspaceConnected] = useState(false);
  const [signingInWorkspace, setSigningInWorkspace] = useState(false);

  // Feedback & confirmation modal
  const [toast, setToast] = useState<ToastState | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const notify = (
    message: string,
    tone: 'success' | 'error' = 'success',
    linkUrl?: string,
    linkLabel?: string,
  ) => {
    setToast({ message, tone, linkUrl, linkLabel });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.linkUrl ? 8000 : 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  // Persist shop state to localStorage
  useEffect(() => {
    saveCatalog(catalog);
  }, [catalog]);

  useEffect(() => {
    saveInvoices(invoices);
  }, [invoices]);

  useEffect(() => {
    saveInvoiceCounter(nextCounter);
  }, [nextCounter]);

  useEffect(() => {
    saveCustomEmblemSvg(customEmblemSvg);
  }, [customEmblemSvg]);

  useEffect(() => {
    saveDiscordWebhookUrl(discordWebhookUrl);
  }, [discordWebhookUrl]);

  // Subscribe to Firebase Auth state for Google Workspace
  useEffect(() => {
    const unsub = initWorkspaceAuth(
      (user) => {
        setWorkspaceUser(user);
        setWorkspaceConnected(true);
      },
      () => {
        setWorkspaceUser(null);
        setWorkspaceConnected(false);
      },
    );
    return () => unsub();
  }, []);

  const isSavedInvoice = useMemo(
    () => invoices.some((inv) => inv.id === activeInvoice.id),
    [invoices, activeInvoice.id],
  );

  const handleInvoiceChange = (updated: Invoice) => {
    setActiveInvoice(updated);
    // Keep already-saved invoices synced in real time when edited
    setInvoices((prev) => {
      if (!prev.some((inv) => inv.id === updated.id)) return prev;
      return prev.map((inv) => (inv.id === updated.id ? updated : inv));
    });
  };

  const handleSaveInvoice = () => {
    const now = new Date().toISOString();
    const toSave: Invoice = { ...activeInvoice, updatedAt: now };

    if (isSavedInvoice) {
      setInvoices((prev) => prev.map((inv) => (inv.id === toSave.id ? toSave : inv)));
      notify(`Updated ${toSave.invoiceNumber}.`);
      return;
    }

    setInvoices((prev) => [toSave, ...prev]);
    const numMatch = toSave.invoiceNumber.match(/(\d+)$/);
    const parsedNum = numMatch ? parseInt(numMatch[1], 10) : nextCounter;
    setNextCounter((prev) => Math.max(prev, parsedNum + 1));
    notify(`Saved ${toSave.invoiceNumber} to Invoice History.`);
  };

  const handleNewInvoice = () => {
    const fresh = createBlankInvoice(nextCounter);
    setActiveInvoice(fresh);
    setActiveTab('invoice');
    setMobileMenuOpen(false);
    notify(`Started new draft ${fresh.invoiceNumber}.`);
  };

  const handleOpenInvoice = (invoice: Invoice) => {
    setActiveInvoice(invoice);
    setActiveTab('invoice');
  };

  const handleDuplicateInvoice = (source: Invoice) => {
    const dupNumber = formatInvoiceNumber(nextCounter);
    const now = new Date().toISOString();
    const duplicated: Invoice = {
      ...source,
      id: createId('inv'),
      invoiceNumber: dupNumber,
      date: getTodayDateString(),
      items: source.items.map((item) => ({ ...item, id: createId('line') })),
      payment: {
        depositPaid: false,
        orderCompleted: false,
        finalPaid: false,
        delivered: false,
      },
      createdAt: now,
      updatedAt: now,
    };
    setInvoices((prev) => [duplicated, ...prev]);
    setNextCounter((prev) => prev + 1);
    setActiveInvoice(duplicated);
    setActiveTab('invoice');
    notify(`Duplicated ${source.invoiceNumber} as ${dupNumber}.`);
  };

  const handleRequestDeleteInvoice = (invoice: Invoice) => {
    setPendingConfirm({
      title: `Delete ${invoice.invoiceNumber}?`,
      description: `This permanently removes the invoice for ${
        invoice.customerName.trim() || 'Unnamed Customer'
      } from local browser storage.`,
      confirmLabel: 'Delete Invoice',
      tone: 'danger',
      action: () => {
        setInvoices((prev) => prev.filter((inv) => inv.id !== invoice.id));
        if (activeInvoice.id === invoice.id) {
          setActiveInvoice(createBlankInvoice(nextCounter));
        }
        notify(`Deleted ${invoice.invoiceNumber}.`);
      },
    });
  };

  const handleRequestResetCatalog = () => {
    setPendingConfirm({
      title: 'Reset price catalog to defaults?',
      description:
        "This restores all 8 default Panda/Raven's Shop items and prices. Existing saved invoices will not be modified.",
      confirmLabel: 'Reset Catalog',
      tone: 'danger',
      action: () => {
        setCatalog(DEFAULT_CATALOG);
        notify('Price catalog restored to defaults.');
      },
    });
  };

  const handleExportJson = () => {
    const payload = buildBackupPayload(invoices, catalog, nextCounter);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `panda-ravens-shop-backup-${getTodayDateString()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${invoices.length} invoice(s) as JSON backup.`);
  };

  const handleImportJson = (rawText: string) => {
    try {
      const imported = parseBackupJson(rawText);
      setPendingConfirm({
        title: `Import ${imported.invoices.length} invoice(s)?`,
        description:
          'Imported invoices will be merged into your browser history (matching IDs updated, new ones added).',
        confirmLabel: 'Import Backup',
        tone: 'primary',
        action: () => {
          setInvoices((prev) => {
            const map = new Map<string, Invoice>(prev.map((i) => [i.id, i]));
            for (const inv of imported.invoices) {
              map.set(inv.id, inv);
            }
            return Array.from(map.values()).sort((a, b) =>
              b.updatedAt.localeCompare(a.updatedAt),
            );
          });
          if (imported.catalog && imported.catalog.length > 0) {
            setCatalog(imported.catalog);
          }
          if (imported.nextCounter) {
            setNextCounter((prev) => Math.max(prev, imported.nextCounter!));
          }
          notify(`Imported ${imported.invoices.length} invoice(s) from backup.`);
        },
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to read JSON backup.', 'error');
    }
  };

  // Workspace Auth + Confirmed Mutation Helpers
  const handleWorkspaceSignIn = async () => {
    setSigningInWorkspace(true);
    try {
      const { user } = await signInWithGoogleWorkspace();
      setWorkspaceUser(user);
      setWorkspaceConnected(true);
      notify(`Connected to Google Workspace as ${user.email || user.displayName}.`);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.',
        'error',
      );
    } finally {
      setSigningInWorkspace(false);
    }
  };

  const handleWorkspaceSignOut = async () => {
    await signOutWorkspace();
    setWorkspaceUser(null);
    setWorkspaceConnected(false);
    notify('Signed out of Google Workspace.');
  };

  const ensureWorkspaceToken = async (): Promise<string | null> => {
    const existing = getWorkspaceAccessToken();
    if (existing) return existing;
    try {
      setSigningInWorkspace(true);
      const { user, accessToken } = await signInWithGoogleWorkspace();
      setWorkspaceUser(user);
      setWorkspaceConnected(true);
      return accessToken;
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Please sign in with Google to use Workspace exports.',
        'error',
      );
      return null;
    } finally {
      setSigningInWorkspace(false);
    }
  };

  const requestExportInvoiceDoc = (invoice: Invoice) => {
    setPendingConfirm({
      title: `Create Google Doc for ${invoice.invoiceNumber}?`,
      description: `This will create a new formatted Google Doc in your Google Drive for ${
        invoice.customerName.trim() || 'this customer'
      } with all items, 50/50 payment totals, and terms.`,
      confirmLabel: 'Create Google Doc',
      tone: 'primary',
      action: async () => {
        const token = await ensureWorkspaceToken();
        if (!token) return;
        const { documentUrl } = await exportInvoiceToGoogleDoc(token, invoice);
        notify('Invoice exported to Google Docs.', 'success', documentUrl, 'Open Doc');
      },
    });
  };

  const requestSavePngToDrive = (invoice: Invoice, pngBlob: Blob) => {
    const filename = `${invoice.invoiceNumber}_${(invoice.customerName || 'customer')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')}.png`;
    setPendingConfirm({
      title: `Upload ${filename} to Google Drive?`,
      description:
        'This uploads a PNG snapshot of the current styled invoice card to your Google Drive.',
      confirmLabel: 'Upload PNG to Drive',
      tone: 'primary',
      action: async () => {
        const token = await ensureWorkspaceToken();
        if (!token) return;
        const { fileUrl } = await uploadFileToGoogleDrive(token, filename, 'image/png', pngBlob);
        notify('Invoice PNG uploaded to Google Drive.', 'success', fileUrl, 'Open in Drive');
      },
    });
  };

  const requestExportSheets = (targetInvoices: Invoice[]) => {
    setPendingConfirm({
      title: `Export ${targetInvoices.length} invoice(s) to Google Sheets?`,
      description:
        'This creates a new Google Sheet containing your invoice ledger, 50/50 deposits received, and outstanding balances.',
      confirmLabel: 'Create Google Sheet',
      tone: 'primary',
      action: async () => {
        const token = await ensureWorkspaceToken();
        if (!token) return;
        const { spreadsheetUrl } = await exportInvoicesToGoogleSheet(token, targetInvoices);
        notify(
          `Exported ${targetInvoices.length} invoice(s) to Google Sheets.`,
          'success',
          spreadsheetUrl,
          'Open Sheet',
        );
      },
    });
  };

  const requestBackupJsonToDrive = () => {
    const filename = `panda-ravens-shop-backup-${getTodayDateString()}.json`;
    setPendingConfirm({
      title: `Save JSON backup to Google Drive?`,
      description: `This uploads ${filename} containing ${invoices.length} invoice(s) and ${catalog.length} catalog items to your Google Drive.`,
      confirmLabel: 'Upload Backup',
      tone: 'primary',
      action: async () => {
        const token = await ensureWorkspaceToken();
        if (!token) return;
        const payload = JSON.stringify(buildBackupPayload(invoices, catalog, nextCounter), null, 2);
        const { fileUrl } = await uploadFileToGoogleDrive(
          token,
          filename,
          'application/json',
          payload,
        );
        notify('JSON backup saved to Google Drive.', 'success', fileUrl, 'Open in Drive');
      },
    });
  };

  const handleConfirmExecute = async () => {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    try {
      await pendingConfirm.action();
      setPendingConfirm(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleApplyParsedOrder = (payload: {
    customerName?: string;
    notes?: string;
    items: InvoiceLineItem[];
  }) => {
    const updated: Invoice = {
      ...activeInvoice,
      customerName: payload.customerName?.trim()
        ? payload.customerName.trim()
        : activeInvoice.customerName,
      notes: payload.notes?.trim()
        ? activeInvoice.notes
          ? `${activeInvoice.notes}\n${payload.notes.trim()}`
          : payload.notes.trim()
        : activeInvoice.notes,
      items: [...activeInvoice.items, ...payload.items],
      updatedAt: new Date().toISOString(),
    };
    handleInvoiceChange(updated);
    setActiveTab('invoice');
  };

  const handleAddCatalogItemById = (catalogItemId: string) => {
    const cat = catalog.find((c) => c.id === catalogItemId);
    if (!cat) return;
    handleApplyParsedOrder({
      items: [
        {
          id: createId('line'),
          catalogItemId: cat.id,
          name: cat.name,
          quantity: 1,
          unitPrice: cat.defaultPrice,
          unitLabel: cat.unitLabel,
          isCustom: false,
          minPrice: cat.minPrice,
          maxPrice: cat.maxPrice,
        },
      ],
    });
    notify(`Added ${cat.name} to ${activeInvoice.invoiceNumber}.`);
  };

  const handleShopLogout = async () => {
    if (shopSession?.token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${shopSession.token}` },
      }).catch(() => {});
    }
    setShopSession(null);
    setMobileMenuOpen(false);
  };

  if (!shopSession) {
    return (
      <LoginPage
        onAuthenticated={(session) => {
          setShopSession(session);
          notify(`Welcome back, ${session.username}.`);
        }}
      />
    );
  }

  const navItems: Array<{ id: TabId; label: string }> = [
    { id: 'invoice', label: 'Invoice' },
    { id: 'history', label: `History (${invoices.length})` },
    { id: 'analytics', label: 'Analytics' },
    { id: 'settings', label: 'Settings' },
    { id: 'studio', label: 'AI & SVG' },
  ];

  return (
    <div className="min-h-screen bg-[#09070F] text-[#F4F1FA]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-[#2B2145] bg-[#09070F]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => setActiveTab('invoice')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <Crown className="h-5 w-5 shrink-0 text-[#F5B942]" />
            <span className="font-pixel text-sm tracking-wide text-[#F4F1FA] sm:text-base">
              {SHOP_NAME}
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden items-center gap-6 md:flex" aria-label="Primary navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-[#A855F7] text-[#F4F1FA]'
                    : 'border-transparent text-[#9E94B8] hover:border-[#3F2F66] hover:text-[#F4F1FA]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action + Mobile Menu Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleNewInvoice}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#A855F7] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9333EA] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              New Invoice
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#2B2145] text-[#F4F1FA] md:hidden"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav
            className="border-t border-[#2B2145] bg-[#120E1E] px-4 py-3 md:hidden"
            aria-label="Mobile navigation"
          >
            <div className="flex flex-col gap-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`min-h-[44px] rounded-lg px-3 py-2 text-left text-sm font-medium ${
                    activeTab === item.id
                      ? 'bg-[#A855F7]/20 text-[#F4F1FA]'
                      : 'text-[#9E94B8] hover:bg-[#1A142B] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </nav>
        )}
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <WorkspaceBar
          shopUsername={shopSession.username}
          onShopLogout={handleShopLogout}
          user={workspaceUser}
          connected={workspaceConnected}
          signingIn={signingInWorkspace}
          onSignIn={handleWorkspaceSignIn}
          onSignOut={handleWorkspaceSignOut}
        />

        {activeTab === 'invoice' && (
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <InvoiceForm
                invoice={activeInvoice}
                catalog={catalog}
                isSavedInvoice={isSavedInvoice}
                onChange={handleInvoiceChange}
                onSave={handleSaveInvoice}
                onOpenAiParser={() => {
                  setStudioMode('ai');
                  setActiveTab('studio');
                }}
              />
            </div>
            <div className="xl:sticky xl:top-20 xl:col-span-5">
              <InvoicePreview
                invoice={activeInvoice}
                customEmblemSvg={customEmblemSvg}
                discordWebhookUrl={discordWebhookUrl}
                authToken={shopSession.token}
                onOpenWebhookSettings={() => setActiveTab('settings')}
                onNotify={(msg, tone) => notify(msg, tone)}
                onExportDoc={requestExportInvoiceDoc}
                onSavePngToDrive={requestSavePngToDrive}
              />
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <InvoiceHistory
            invoices={invoices}
            onOpenInvoice={handleOpenInvoice}
            onDuplicateInvoice={handleDuplicateInvoice}
            onRequestDeleteInvoice={handleRequestDeleteInvoice}
            onExportJson={handleExportJson}
            onImportJson={handleImportJson}
            onExportSheets={requestExportSheets}
            onBackupJsonToDrive={requestBackupJsonToDrive}
            onCreateNew={handleNewInvoice}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsDashboard
            invoices={invoices}
            onCreateNew={handleNewInvoice}
            onOpenInvoice={handleOpenInvoice}
          />
        )}

        {activeTab === 'settings' && (
          <CatalogManager
            catalog={catalog}
            discordWebhookUrl={discordWebhookUrl}
            authToken={shopSession.token}
            onChangeCatalog={setCatalog}
            onSaveDiscordWebhookUrl={setDiscordWebhookUrl}
            onRequestResetCatalog={handleRequestResetCatalog}
            onNotify={(msg, tone) => notify(msg, tone)}
          />
        )}

        {activeTab === 'studio' && (
          <div className="space-y-6">
            <div className="flex items-center gap-1 self-start rounded-lg border border-[#2B2145] bg-[#120E1E] p-1 w-fit">
              <button
                type="button"
                onClick={() => setStudioMode('ai')}
                className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  studioMode === 'ai'
                    ? 'bg-[#A855F7] text-white'
                    : 'text-[#9E94B8] hover:text-white'
                }`}
              >
                AI Workbench
              </button>
              <button
                type="button"
                onClick={() => setStudioMode('svg')}
                className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  studioMode === 'svg'
                    ? 'bg-[#A855F7] text-white'
                    : 'text-[#9E94B8] hover:text-white'
                }`}
              >
                Editable SVG Studio
              </button>
            </div>

            {studioMode === 'ai' ? (
              <AIStudio
                catalog={catalog}
                invoices={invoices}
                activeInvoice={activeInvoice}
                authToken={shopSession.token}
                onApplyParsedOrder={handleApplyParsedOrder}
                onOpenInvoiceById={(id) => {
                  const found = invoices.find((inv) => inv.id === id);
                  if (found) handleOpenInvoice(found);
                }}
                onAddCatalogItemToInvoice={handleAddCatalogItemById}
                onNotify={(msg, tone) => notify(msg, tone)}
              />
            ) : (
              <SvgLayerStudio
                activeInvoiceEmblemSvg={customEmblemSvg}
                authToken={shopSession.token}
                onApplyEmblemToInvoice={setCustomEmblemSvg}
                onNotify={(msg, tone) => notify(msg, tone)}
              />
            )}
          </div>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="mt-10 border-t border-[#1D1631] py-6">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 px-4 text-xs text-[#685E82] sm:px-6">
          <span>{SHOP_NAME} · All shop records stored locally in your browser</span>
          <span>50/50 Deposit &amp; Delivery Policy Enforced</span>
        </div>
      </footer>

      {/* Confirmation Modal */}
      <ConfirmModal
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        confirmLabel={pendingConfirm?.confirmLabel || 'Confirm'}
        tone={pendingConfirm?.tone || 'primary'}
        busy={confirmBusy}
        onConfirm={handleConfirmExecute}
        onCancel={() => setPendingConfirm(null)}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed right-4 bottom-4 z-50 flex max-w-md items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-2xl ${
            toast.tone === 'error'
              ? 'border-rose-500/45 bg-[#1B0D18] text-rose-200'
              : 'border-[#A855F7]/50 bg-[#150F26] text-[#F4F1FA]'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span className="flex-1">{toast.message}</span>
          {toast.linkUrl && (
            <a
              href={toast.linkUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#F5B942] hover:underline whitespace-nowrap"
            >
              {toast.linkLabel || 'Open'}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-[#9E94B8] hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
