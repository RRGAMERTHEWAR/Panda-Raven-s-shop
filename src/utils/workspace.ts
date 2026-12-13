import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  IMPORTANT_TERMS,
  Invoice,
  SHOP_NAME,
  calculateInvoiceTotals,
  calculatePaidAmounts,
  formatFullCurrency,
  formatShortCurrency,
  getInvoiceStage,
  getInvoiceStatusBadge,
} from '../types/shop';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/documents',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initWorkspaceAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain a Google Workspace access token. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutWorkspace(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

async function workspaceFetch(url: string, accessToken: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Google Workspace request failed (${res.status}): ${body || res.statusText}`);
  }
  return res.json();
}

export async function exportInvoicesToGoogleSheet(
  accessToken: string,
  invoices: Invoice[],
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const title = `${SHOP_NAME} — Invoice Ledger (${new Date().toISOString().slice(0, 10)})`;
  const created = await workspaceFetch('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title },
    }),
  });

  const spreadsheetId: string = created.spreadsheetId;
  const spreadsheetUrl: string = created.spreadsheetUrl;
  // Read actual first sheet name from returned metadata instead of hardcoding "Sheet1"
  const sheetTitle: string = created.sheets?.[0]?.properties?.title || 'Sheet1';
  const escapedTab = `'${sheetTitle.replace(/'/g, "''")}'`;

  const rows: (string | number)[][] = [
    [
      'Invoice #',
      'Date',
      'Customer IGN',
      'Status',
      'Stage',
      'Items',
      'Total',
      'Short Total',
      'Deposit (50%)',
      'Final (50%)',
      'Received',
      'Outstanding',
      'Notes',
    ],
    ...invoices.map((inv) => {
      const { total, firstPayment, finalPayment } = calculateInvoiceTotals(inv.items);
      const { received, outstanding } = calculatePaidAmounts(inv);
      const itemSummary = inv.items.map((i) => `${i.name} x${i.quantity}`).join('; ');
      return [
        inv.invoiceNumber,
        inv.date,
        inv.customerName || 'TBD',
        getInvoiceStatusBadge(inv.payment),
        getInvoiceStage(inv.payment),
        itemSummary,
        total,
        formatShortCurrency(total),
        firstPayment,
        finalPayment,
        received,
        outstanding,
        inv.notes || '',
      ];
    }),
  ];

  await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A1`)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: rows }),
    },
  );

  return { spreadsheetId, spreadsheetUrl };
}

export async function exportInvoiceToGoogleDoc(
  accessToken: string,
  invoice: Invoice,
): Promise<{ documentId: string; documentUrl: string }> {
  const title = `${SHOP_NAME} — ${invoice.invoiceNumber} (${invoice.customerName.trim() || 'Customer'})`;
  const created = await workspaceFetch('https://docs.googleapis.com/v1/documents', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });

  const documentId: string = created.documentId;
  const { total, firstPayment, finalPayment } = calculateInvoiceTotals(invoice.items);

  const lines = [
    `${SHOP_NAME} — OFFICIAL INVOICE\n`,
    `Invoice Number: ${invoice.invoiceNumber}\n`,
    `Date: ${invoice.date}\n`,
    `Customer IGN: ${invoice.customerName.trim() || 'TBD'}\n`,
    `Status: ${getInvoiceStatusBadge(invoice.payment)} (${getInvoiceStage(invoice.payment)})\n\n`,
    `ORDER ITEMS\n`,
    ...(invoice.items.length > 0
      ? invoice.items.map(
          (i) =>
            `• ${i.name} — Qty ${i.quantity} × ${formatFullCurrency(i.unitPrice)} = ${formatFullCurrency(
              i.quantity * i.unitPrice,
            )} (${formatShortCurrency(i.quantity * i.unitPrice)})\n`,
        )
      : ['• No line items\n']),
    `\n50/50 PAYMENT BREAKDOWN\n`,
    `Total: ${formatFullCurrency(total)} (${formatShortCurrency(total)})\n`,
    `First Payment (50% Deposit): ${formatFullCurrency(firstPayment)} (${formatShortCurrency(firstPayment)}) — ${
      invoice.payment.depositPaid ? 'Paid' : 'Pending'
    }\n`,
    `Final Payment (50% Before Delivery): ${formatFullCurrency(finalPayment)} (${formatShortCurrency(finalPayment)}) — ${
      invoice.payment.finalPaid ? 'Paid' : 'Pending'
    }\n`,
    ...(invoice.notes.trim() ? [`\nNotes: ${invoice.notes.trim()}\n`] : []),
    `\nIMPORTANT TERMS\n`,
    ...IMPORTANT_TERMS.map((t) => `• ${t}\n`),
  ];

  await workspaceFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: lines.join(''),
            },
          },
        ],
      }),
    },
  );

  return {
    documentId,
    documentUrl: `https://docs.google.com/document/d/${documentId}/edit`,
  };
}

export async function uploadFileToGoogleDrive(
  accessToken: string,
  filename: string,
  mimeType: string,
  content: Blob | string,
): Promise<{ fileId: string; fileUrl: string }> {
  const metadata = { name: filename, mimeType };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', typeof content === 'string' ? new Blob([content], { type: mimeType }) : content);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    },
  );
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Google Drive upload failed (${res.status}): ${body || res.statusText}`);
  }
  const data = await res.json();
  return {
    fileId: data.id,
    fileUrl: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}
