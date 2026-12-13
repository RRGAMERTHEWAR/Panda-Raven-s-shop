import 'dotenv/config';
import crypto from 'crypto';
import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '50mb' }));

// --- Shop Owner Authentication (RavenReap & Panda) ---
const SHOP_ACCOUNTS = ['RavenReap', 'Panda'] as const;
type ShopUsername = (typeof SHOP_ACCOUNTS)[number];

const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

interface StoredCredential {
  salt: string;
  hash: string;
}

const claimedCredentials = new Map<ShopUsername, StoredCredential>();
const revokedTokens = new Set<string>();

function resolveShopUsername(raw: unknown): ShopUsername | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  return SHOP_ACCOUNTS.find((u) => u.toLowerCase() === trimmed) ?? null;
}

function getEnvPassword(username: ShopUsername): string {
  if (username === 'RavenReap') return (process.env.RAVENREAP_PASSWORD || '').trim();
  return (process.env.PANDA_PASSWORD || '').trim();
}

function hashPassword(password: string): StoredCredential {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyAgainstHash(password: string, cred: StoredCredential): boolean {
  const derived = crypto.scryptSync(password, cred.salt, 64);
  const expected = Buffer.from(cred.hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyAgainstPlainEnv(password: string, envPass: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(envPass).digest();
  return crypto.timingSafeEqual(a, b);
}

function issueSessionToken(username: ShopUsername): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: expiresAt, jti: crypto.randomBytes(8).toString('hex') }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifySessionToken(token: string): ShopUsername | null {
  if (!token || revokedTokens.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      u?: string;
      exp?: number;
    };
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return resolveShopUsername(parsed.u);
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
}

function requireShopAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const token = extractBearerToken(req);
  const username = verifySessionToken(token);
  if (!username) {
    res.status(401).json({ error: 'Please sign in as RavenReap or Panda to access this feature.' });
    return;
  }
  next();
}

app.get('/api/auth/status', (_req, res) => {
  const accounts = SHOP_ACCOUNTS.map((username) => {
    const hasEnv = Boolean(getEnvPassword(username));
    const hasClaimed = claimedCredentials.has(username);
    return {
      username,
      configured: hasEnv || hasClaimed,
      source: hasEnv ? 'env' : hasClaimed ? 'claimed' : 'unclaimed',
    };
  });
  res.json({ accounts });
});

app.post('/api/auth/claim', (req, res) => {
  const { username: rawUsername, password } = req.body as {
    username?: string;
    password?: string;
  };
  const username = resolveShopUsername(rawUsername);
  if (!username) {
    res.status(400).json({ error: 'Select either RavenReap or Panda.' });
    return;
  }
  if (getEnvPassword(username) || claimedCredentials.has(username)) {
    res.status(409).json({
      error: `${username} already has a password configured. Please sign in instead.`,
    });
    return;
  }
  if (typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'Choose a password with at least 6 characters.' });
    return;
  }
  claimedCredentials.set(username, hashPassword(password));
  const { token, expiresAt } = issueSessionToken(username);
  res.json({ username, token, expiresAt });
});

app.post('/api/auth/login', (req, res) => {
  const { username: rawUsername, password } = req.body as {
    username?: string;
    password?: string;
  };
  const username = resolveShopUsername(rawUsername);
  if (!username) {
    res.status(401).json({ error: 'Invalid username. Use RavenReap or Panda.' });
    return;
  }
  if (typeof password !== 'string' || !password) {
    res.status(400).json({ error: 'Please enter your password.' });
    return;
  }

  const envPass = getEnvPassword(username);
  if (envPass) {
    if (!verifyAgainstPlainEnv(password, envPass)) {
      res.status(401).json({ error: 'Incorrect password.' });
      return;
    }
  } else {
    const claimed = claimedCredentials.get(username);
    if (!claimed) {
      res.status(400).json({
        error: `${username} has not set a password yet. Claim this account first.`,
      });
      return;
    }
    if (!verifyAgainstHash(password, claimed)) {
      res.status(401).json({ error: 'Incorrect password.' });
      return;
    }
  }

  const { token, expiresAt } = issueSessionToken(username);
  res.json({ username, token, expiresAt });
});

app.get('/api/auth/me', (req, res) => {
  const token = extractBearerToken(req);
  const username = verifySessionToken(token);
  if (!username) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  res.json({ username });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) revokedTokens.add(token);
  res.json({ ok: true });
});

app.use('/api/ai', requireShopAuth);
app.use('/api/discord', requireShopAuth);

function getClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check your key in the Settings > Secrets panel.',
    );
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  const decisionsAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai, decisionsAi };
}

function handleApiError(res: express.Response, err: unknown) {
  const error = err as { status?: number; message?: string };
  const status = typeof error?.status === 'number' && error.status >= 400 && error.status < 600
    ? error.status
    : 500;
  const message =
    error?.message || 'An unexpected error occurred while contacting the Gemini API.';
  console.error('[Gemini API error]:', message);
  res.status(status).json({ error: message });
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

// 1. Low-latency Discord order text -> structured invoice items (gemini-3.5-flash-lite)
app.post('/api/ai/quick-parse', async (req, res) => {
  try {
    const { message, catalog } = req.body as {
      message?: string;
      catalog?: Array<{ id: string; name: string; defaultPrice: number; unitLabel?: string }>;
    };
    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Please paste a customer order message to parse.' });
      return;
    }

    const { ai } = getClients();
    const catalogContext = Array.isArray(catalog)
      ? catalog
          .map((c) => `- ${c.name} (id: ${c.id}, price: ${c.defaultPrice}, unit: ${c.unitLabel || 'each'})`)
          .join('\n')
      : '';

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Shop Catalog:\n${catalogContext}\n\nCustomer Discord Message:\n${message}`,
      config: {
        systemInstruction:
          "You parse Minecraft shop customer messages for Panda/Raven's Shop into structured invoice fields. Match items to the provided catalog whenever possible using catalogItemId and catalog defaultPrice (unless the buyer specifies a price for Elytras or a custom item). Extract customer IGN if mentioned and concise order notes.",
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            customerName: { type: Type.STRING, description: 'Minecraft username / IGN if found, else empty string.' },
            notes: { type: Type.STRING, description: 'Special enchantments, trim colors, timing, or delivery notes.' },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  catalogItemId: { type: Type.STRING, description: 'Matching catalog item id, or empty string if custom.' },
                  name: { type: Type.STRING, description: 'Item name.' },
                  quantity: { type: Type.INTEGER, description: 'Positive integer quantity.' },
                  unitPrice: { type: Type.NUMBER, description: 'Unit price in in-game currency.' },
                  isCustom: { type: Type.BOOLEAN, description: 'True if not in the catalog.' },
                },
                required: ['name', 'quantity', 'unitPrice', 'isCustom'],
              },
            },
          },
          required: ['customerName', 'notes', 'items'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    handleApiError(res, err);
  }
});

// 2. Multimodal Document, Image & Video Analyzer (gemini-4-hydrogen)
app.post('/api/ai/analyze-file', async (req, res) => {
  try {
    const { fileData, mimeType, fileName, prompt, catalog } = req.body as {
      fileData?: string;
      mimeType?: string;
      fileName?: string;
      prompt?: string;
      catalog?: Array<{ id: string; name: string; defaultPrice: number }>;
    };

    if (!fileData || !mimeType) {
      res.status(400).json({ error: 'Please upload a document, image, or video file.' });
      return;
    }

    const { ai } = getClients();
    const catalogSummary = Array.isArray(catalog)
      ? catalog.map((c) => `${c.name} (${c.defaultPrice.toLocaleString()})`).join(', ')
      : '';

    const userQuestion =
      prompt?.trim() ||
      'Summarize the key points, list any Minecraft items, quantities, enchants, or prices found, and highlight details relevant for an invoice.';

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: fileData,
            },
          },
          {
            text: `File name: ${fileName || 'upload'}\nShop catalog reference: ${catalogSummary}\n\nRequest: ${userQuestion}`,
          },
        ],
      },
      config: {
        systemInstruction:
          "You are an expert assistant for Panda/Raven's Shop (a Minecraft item shop). Analyze uploaded documents (PDF, DOCX, XLSX, PPTX), inventory/chest screenshots, or trade videos accurately. Return a structured JSON object with a concise summary, key bullet points, and any extracted invoice line items that match the shop catalog or should be added as custom lines.",
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING, description: 'Clear overview answering the user question grounded in the file.' },
            keyPoints: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Actionable bullet points extracted from the file.',
            },
            extractedItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  quantity: { type: Type.INTEGER },
                  unitPrice: { type: Type.NUMBER },
                  isCustom: { type: Type.BOOLEAN },
                },
                required: ['name', 'quantity', 'unitPrice', 'isCustom'],
              },
            },
          },
          required: ['summary', 'keyPoints', 'extractedItems'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    handleApiError(res, err);
  }
});

// 3. High-Thinking Pricing & Economy Strategist + Web Search Grounding (gemini-4-hydrogen)
app.post('/api/ai/research', async (req, res) => {
  try {
    const { query, useSearch, catalogSummary, activeInvoiceSummary } = req.body as {
      query?: string;
      useSearch?: boolean;
      catalogSummary?: string;
      activeInvoiceSummary?: string;
    };

    if (!query || !query.trim()) {
      res.status(400).json({ error: 'Please enter a pricing, crafting, or Minecraft economy question.' });
      return;
    }

    const { ai } = getClients();
    const contextText = [
      catalogSummary ? `Current Shop Catalog:\n${catalogSummary}` : '',
      activeInvoiceSummary ? `Active Draft Invoice:\n${activeInvoiceSummary}` : '',
      `Question / Research Topic:\n${query.trim()}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: contextText,
      config: {
        systemInstruction:
          "You are a strategic Minecraft SMP economy and shop operations advisor for Panda/Raven's Shop. Give clear, practical, structured recommendations with concrete numbers, crafting/enchanting trade-offs, and 50/50 deposit protection advice. Keep sections well-organized with headings and concise bullets.",
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.HIGH,
        },
        ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}),
      },
    });

    const groundingChunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const sources = groundingChunks
      .map((chunk: { web?: { uri?: string; title?: string } }) =>
        chunk?.web?.uri
          ? { title: chunk.web.title || chunk.web.uri, uri: chunk.web.uri }
          : null,
      )
      .filter(Boolean);

    res.json({
      answer: response.text ?? '',
      sources,
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

// 4. Semantic & Multimodal Search / Match (gemini-embedding-2)
app.post('/api/ai/embed-search', async (req, res) => {
  try {
    const { queryText, imageBase64, imageMimeType, documents } = req.body as {
      queryText?: string;
      imageBase64?: string;
      imageMimeType?: string;
      documents?: Array<{ id: string; kind: 'catalog' | 'invoice'; title: string; text: string }>;
    };

    if (!documents || documents.length === 0) {
      res.status(400).json({ error: 'No catalog items or invoices available to search.' });
      return;
    }
    if (!queryText?.trim() && !imageBase64) {
      res.status(400).json({ error: 'Enter a search phrase or upload a reference screenshot.' });
      return;
    }

    const { ai } = getClients();

    const queryParts: Array<string | { inlineData: { data: string; mimeType: string } }> = [];
    if (queryText?.trim()) {
      queryParts.push(queryText.trim());
    }
    if (imageBase64 && imageMimeType) {
      queryParts.push({
        inlineData: { data: imageBase64, mimeType: imageMimeType },
      });
    }

    const [queryRes, docRes] = await Promise.all([
      ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: queryParts,
      }),
      ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: documents.map((d) => d.text),
      }),
    ]);

    const queryEmbeddings = queryRes.embeddings ?? [];
    // Average embeddings if both text and image were provided
    const dim = queryEmbeddings[0]?.values?.length ?? 0;
    if (dim === 0) {
      throw new Error('Failed to generate query embedding.');
    }
    const avgQuery = new Array<number>(dim).fill(0);
    for (const emb of queryEmbeddings) {
      const vals = emb.values ?? [];
      for (let i = 0; i < dim; i++) {
        avgQuery[i] += (vals[i] ?? 0) / queryEmbeddings.length;
      }
    }

    const docEmbeddings = docRes.embeddings ?? [];
    const ranked = documents
      .map((doc, idx) => {
        const vec = docEmbeddings[idx]?.values ?? [];
        const score = cosineSimilarity(avgQuery, vec);
        return {
          id: doc.id,
          kind: doc.kind,
          title: doc.title,
          snippet: doc.text,
          similarity: Math.round(score * 1000) / 10,
        };
      })
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 8);

    res.json({ results: ranked });
  } catch (err) {
    handleApiError(res, err);
  }
});

// 5. Calibrated Order Scoring & Policy Decisions (gemini-decision-1 via Decisions API v1beta)
app.post('/api/ai/decide', async (req, res) => {
  try {
    const { orderPayload } = req.body as { orderPayload?: Record<string, unknown> };
    if (!orderPayload) {
      res.status(400).json({ error: 'Order details are required for decision scoring.' });
      return;
    }

    const { decisionsAi } = getClients();

    const complexityCriteria = [
      'Standard shelf order: common catalog gear, low quantity, minimal prep time.',
      'Moderate craft order: mixed maxed kits or trims requiring short preparation.',
      'Heavy bulk or rare stock order: multiple maxed sets, shulkers, or Elytra sourcing.',
      'High-complexity custom build: custom items, large clan volume, or tight deadline notes.',
    ];

    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-1',
      input: [
        {
          type: 'text',
          text: `Panda/Raven's Shop Minecraft Invoice Payload:\n${JSON.stringify(orderPayload)}`,
        },
      ],
      questions: {
        requires_extra_lead_time: {
          type: 'noul',
          instructions:
            'Does this order likely require extended custom preparation time beyond standard same-day stock fulfillment?',
          criteria: {
            true_description:
              'Includes custom items, multiple shulkers/elytras, large quantities, or complex notes.',
            false_description: 'Small standard catalog order easily fulfilled from regular stock.',
          },
        },
        high_deposit_priority: {
          type: 'noul',
          instructions:
            'Is enforcing the upfront 50% deposit especially critical before acquiring materials or starting work on this order?',
          criteria: {
            true_description:
              'High total value (5M+), rare items like Elytras/Netherite Armor, custom lines, or unpaid deposit.',
            false_description: 'Low-value standard order or deposit is already confirmed paid.',
          },
        },
        fulfillment_lane: {
          type: 'choice',
          instructions: 'Which shop fulfillment queue should handle this invoice?',
          criteria: {
            express_stock: 'Small standard items already common in shop stock.',
            enchanting_bench: 'Maxed Diamond/Netherite tools, armor, or shulker book orders.',
            rare_sourcing: 'Includes Elytras, multiple armor trims, or rare upgrades.',
            custom_commission: 'Includes custom items or detailed special instructions in notes.',
          },
        },
        complexity_rubric: {
          type: 'score',
          instructions: 'Rate the operational complexity and prep effort of this Minecraft shop order.',
          criteria: complexityCriteria,
        },
      },
    });

    if (!result.answers) {
      res.status(400).json({
        error: 'The Decisions API could not score this input (blocked or empty response).',
      });
      return;
    }

    res.json({ answers: result.answers });
  } catch (err) {
    handleApiError(res, err);
  }
});

// 6. Editable Layered SVG Generator (gemini-4-hydrogen generating structured <g> SVG layers)
app.post('/api/ai/svg-layers', async (req, res) => {
  try {
    const { prompt, style } = req.body as { prompt?: string; style?: string };
    if (!prompt || !prompt.trim()) {
      res.status(400).json({ error: 'Describe the shop badge, seal, or banner you want to generate.' });
      return;
    }

    const { ai } = getClients();
    const isBanner = style === 'banner';
    const viewBox = isBanner ? '0 0 800 240' : '0 0 320 320';

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Design request: ${prompt.trim()}\nFormat: ${isBanner ? 'Wide Discord Shop Banner (800x240)' : 'Square Shop Emblem / Invoice Seal (320x320)'}\nViewBox: ${viewBox}`,
      config: {
        systemInstruction: `You are a vector graphic designer crafting editable layered SVGs for Panda/Raven's Shop (a Minecraft End-dimension shop with dark obsidian #09070F, amethyst #1A142B, neon purple #A855F7, and royal gold #F5B942).
Return ONLY valid raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">...</svg> markup with NO markdown fences and NO script tags.
Structure the SVG into 4 to 6 clean, distinct top-level <g id="..." data-layer="Human Readable Layer Name"> groups (e.g., "Background Void", "Rune Frame", "Crown & Wings", "Accent Glow", "Shop Typography").
Include clean editable <text> elements with readable sans/monospace styling for the shop title or seal label.`,
      },
    });

    const raw = (response.text ?? '').trim();
    const svgMatch = raw.match(/<svg[\s\S]*<\/svg>/i);
    if (!svgMatch) {
      throw new Error('The model did not return valid SVG markup. Please try a clearer description.');
    }

    res.json({ svg: svgMatch[0] });
  } catch (err) {
    handleApiError(res, err);
  }
});

// 7. Strictly validated Discord Webhook relay (avoids browser CORS while blocking SSRF)
const ALLOWED_DISCORD_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'canary.discord.com',
  'ptb.discord.com',
]);
const DISCORD_WEBHOOK_PATH_RE =
  /^\/api\/(?:v\d+\/)?webhooks\/\d{17,22}\/[A-Za-z0-9_-]{20,}$/;

function validateDiscordWebhookUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid Discord webhook URL format.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Discord webhook URL must use HTTPS.');
  }
  if (!ALLOWED_DISCORD_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('Webhook URL must point to an official discord.com webhook endpoint.');
  }
  if (parsed.port || parsed.username || parsed.password) {
    throw new Error('Webhook URL cannot include custom ports or embedded credentials.');
  }
  if (!DISCORD_WEBHOOK_PATH_RE.test(parsed.pathname)) {
    throw new Error('Webhook URL must match /api/webhooks/<id>/<token>.');
  }
  return `https://${parsed.hostname.toLowerCase()}${parsed.pathname}`;
}

app.post('/api/discord/send', async (req, res) => {
  try {
    const { webhookUrl, content, username } = req.body as {
      webhookUrl?: string;
      content?: string;
      username?: string;
    };

    if (typeof webhookUrl !== 'string' || !webhookUrl.trim()) {
      res.status(400).json({ error: 'Please configure a Discord webhook URL in Settings first.' });
      return;
    }
    if (typeof content !== 'string' || !content.trim()) {
      res.status(400).json({ error: 'Invoice content cannot be empty.' });
      return;
    }

    let safeUrl: string;
    try {
      safeUrl = validateDiscordWebhookUrl(webhookUrl);
    } catch (validationErr) {
      res.status(400).json({
        error: validationErr instanceof Error ? validationErr.message : 'Invalid webhook URL.',
      });
      return;
    }

    // Discord enforces a 2000-character limit per message; split cleanly on line boundaries if needed
    const safeUsername =
      typeof username === 'string' && username.trim()
        ? username.trim().slice(0, 80)
        : "Panda/Raven's Shop";

    const chunks: string[] = [];
    const lines = content.trim().split('\n');
    let current = '';
    for (const line of lines) {
      const candidate = current ? `${current}\n${line}` : line;
      if (candidate.length > 1950) {
        if (current) chunks.push(current);
        current = line.slice(0, 1950);
      } else {
        current = candidate;
      }
    }
    if (current) chunks.push(current);

    for (const chunk of chunks) {
      const discordRes = await fetch(safeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          username: safeUsername,
          content: chunk,
        }),
      });

      if (!discordRes.ok) {
        const errBody = await discordRes.text().catch(() => '');
        res.status(discordRes.status === 429 ? 429 : 502).json({
          error:
            discordRes.status === 404 || discordRes.status === 401
              ? 'Discord rejected the webhook URL. Verify the webhook still exists in your channel settings.'
              : `Discord returned status ${discordRes.status}${errBody ? `: ${errBody.slice(0, 160)}` : ''}`,
        });
        return;
      }
    }

    res.json({ ok: true, chunksSent: chunks.length });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to deliver invoice to Discord webhook.';
    console.error('[Discord webhook error]:', message);
    res.status(502).json({ error: message });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Vite 8 middlewareMode still injects /@vite/client with a port-24678 WebSocket
    // connection even when hmr: false and ws: false. Serve a lightweight client shim
    // that preserves CSS style injection and HMR context exports without opening a WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ('document' in globalThis) {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`).forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
export class ErrorOverlay extends (typeof HTMLElement !== 'undefined' ? HTMLElement : class {}) {
  close() {}
}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Panda/Raven's Shop server running at http://localhost:${port}`);
  });
}

startServer();
