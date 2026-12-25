import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function loadFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: unknown };
      if (typeof cfg.projectId === 'string' && cfg.projectId.trim()) {
        return cfg.projectId.trim();
      }
    }
  } catch {
    // Ignore config read error; token verifier will fail closed.
  }
  return '';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Failed to load verification certificates');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  certCache = { certs, expiresAt: now + maxAgeSec * 1000 };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf-8')) as T;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(authHeader: string | undefined): Promise<{ uid: string } | null> {
  if (!FIREBASE_PROJECT_ID || !authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(parts[0]);
  const payload = decodeBase64UrlJson<{
    iss?: unknown;
    aud?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    email_verified?: unknown;
  }>(parts[1]);

  if (!header || !payload || header.alg !== 'RS256' || typeof header.kid !== 'string') {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (
    payload.iss !== expectedIssuer ||
    payload.aud !== FIREBASE_PROJECT_ID ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    payload.email_verified !== true
  ) {
    return null;
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) return null;

  const signature = Buffer.from(
    parts[2].replace(/-/g, '+').replace(/_/g, '/').padEnd(parts[2].length + ((4 - (parts[2].length % 4)) % 4), '='),
    'base64'
  );
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  if (!verifier.verify(cert, signature)) {
    return null;
  }

  return { uid: payload.sub };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface InsightsRequestBody {
  businessName?: string;
  businessCategory?: string;
  rangeLabel?: string;
  question?: string;
  metrics?: {
    totalRevenue?: number;
    txCount?: number;
    avgOrder?: number;
    activeOrdersCount?: number;
    unpaidCount?: number;
    topProducts?: { name: string; qty: number; revenue: number }[];
    paymentBreakdown?: { label: string; amount: number; pct: number }[];
    lowStock?: { name: string; stock: number }[];
    dailyRevenue?: { label: string; amount: number }[];
  };
}

function toSafeText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function toSafeNumber(value: unknown, min = 0, max = 1_000_000_000_000): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(max, Math.max(min, num));
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  if (rateBuckets.size > 500) {
    for (const [k, entry] of rateBuckets.entries()) {
      if (entry.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const current = rateBuckets.get(key);
  if (!current || current.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  if (current.count >= RATE_MAX_REQUESTS) {
    return true;
  }
  current.count += 1;
  return false;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/version', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    if (isProduction) {
      const versionFile = path.resolve(process.cwd(), 'dist', 'version.json');
      if (fs.existsSync(versionFile)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf-8')) as {
            buildId?: string;
            builtAt?: string;
          };
          if (parsed && typeof parsed.buildId === 'string') {
            res.json({
              buildId: parsed.buildId,
              builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : '',
            });
            return;
          }
        } catch {
          // Fall through to safe fallback response below.
        }
      }
    }

    res.json({
      buildId: isProduction ? 'unknown' : 'dev',
      builtAt: '',
    });
  });

  app.post('/api/ai-insights', async (req: Request, res: Response) => {
    let verifiedUser: { uid: string } | null = null;
    try {
      verifiedUser = await verifyFirebaseIdToken(req.headers.authorization);
    } catch {
      res.status(503).json({
        error: 'Layanan verifikasi akun sedang tidak tersedia. Coba sebentar lagi.',
      });
      return;
    }

    if (!verifiedUser) {
      res.status(401).json({
        error: 'Silakan masuk dengan akun BizPOS yang terverifikasi untuk memakai fitur ini.',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(`${verifiedUser.uid}:${clientIp}`)) {
      res.status(429).json({
        error: 'Permintaan sedang terlalu sering. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Fitur ringkasan otomatis belum siap dipakai saat ini.',
        });
        return;
      }

      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        res.status(400).json({ error: 'Data yang dikirim belum sesuai. Coba muat ulang halaman.' });
        return;
      }

      const body = req.body as InsightsRequestBody;
      const businessName = toSafeText(body.businessName, 'Usaha BizPOS', 80);
      const businessCategory = toSafeText(body.businessCategory, 'UMKM', 60);
      const rangeLabel = toSafeText(body.rangeLabel, '7 Hari', 40);
      const question = toSafeText(body.question, '', 400);
      const rawMetrics =
        body.metrics && typeof body.metrics === 'object' && !Array.isArray(body.metrics)
          ? body.metrics
          : {};

      const safeSummary = {
        usaha: businessName,
        kategori: businessCategory,
        periode: rangeLabel,
        totalOmzetRupiah: toSafeNumber(rawMetrics.totalRevenue, 0, 1_000_000_000_000),
        jumlahTransaksiLunas: Math.round(toSafeNumber(rawMetrics.txCount, 0, 1_000_000)),
        rataRataOrderRupiah: toSafeNumber(rawMetrics.avgOrder, 0, 1_000_000_000),
        pesananAktif: Math.round(toSafeNumber(rawMetrics.activeOrdersCount, 0, 100_000)),
        menungguPembayaran: Math.round(toSafeNumber(rawMetrics.unpaidCount, 0, 100_000)),
        produkTerlaris: Array.isArray(rawMetrics.topProducts)
          ? rawMetrics.topProducts
              .slice(0, 5)
              .filter((item) => item && typeof item === 'object')
              .map((item) => ({
                name: toSafeText((item as { name?: unknown }).name, 'Produk', 80),
                qty: Math.round(toSafeNumber((item as { qty?: unknown }).qty, 0, 100_000)),
                revenue: toSafeNumber((item as { revenue?: unknown }).revenue, 0, 1_000_000_000_000),
              }))
          : [],
        komposisiPembayaran: Array.isArray(rawMetrics.paymentBreakdown)
          ? rawMetrics.paymentBreakdown
              .slice(0, 4)
              .filter((item) => item && typeof item === 'object')
              .map((item) => ({
                label: toSafeText((item as { label?: unknown }).label, 'Metode', 40),
                amount: toSafeNumber((item as { amount?: unknown }).amount, 0, 1_000_000_000_000),
                pct: Math.round(toSafeNumber((item as { pct?: unknown }).pct, 0, 100)),
              }))
          : [],
        stokMenipis: Array.isArray(rawMetrics.lowStock)
          ? rawMetrics.lowStock
              .slice(0, 6)
              .filter((item) => item && typeof item === 'object')
              .map((item) => ({
                name: toSafeText((item as { name?: unknown }).name, 'Produk', 80),
                stock: Math.round(toSafeNumber((item as { stock?: unknown }).stock, 0, 1_000_000)),
              }))
          : [],
        trenHarian: Array.isArray(rawMetrics.dailyRevenue)
          ? rawMetrics.dailyRevenue
              .slice(0, 7)
              .filter((item) => item && typeof item === 'object')
              .map((item) => ({
                label: toSafeText((item as { label?: unknown }).label, '-', 20),
                amount: toSafeNumber((item as { amount?: unknown }).amount, 0, 1_000_000_000_000),
              }))
          : [],
      };

      const systemInstruction =
        'Anda membantu pemilik toko, warung, atau kafe membaca data penjualan BizPOS. ' +
        'Tulis dalam Bahasa Indonesia yang santai, sopan, dan mudah dipahami sehari-hari—tanpa istilah teknis atau bahasa mesin yang kaku. ' +
        'Gunakan hanya angka dari data yang diberikan. Bila penjualan masih nol, beri saran langkah awal yang nyata untuk membuka pesanan pertama.';

      const userPrompt = question
        ? `Data toko:\n${JSON.stringify(safeSummary, null, 2)}\n\nPertanyaan pemilik: ${question}\n\nJawab sesuai format JSON.`
        : `Tinjau data toko berikut dan tulis ringkasan serta tiga tindakan utama terkait stok, antrean pesanan, dan pembayaran:\n${JSON.stringify(safeSummary, null, 2)}`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: userPrompt,
        system_instruction: systemInstruction,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: {
                type: 'string',
                description: 'Ringkasan utama 1 kalimat singkat (maks 14 kata).',
              },
              summary: {
                type: 'string',
                description: 'Analisis singkat performa 2-3 kalimat berdasarkan data.',
              },
              highlights: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    priority: { type: 'string' },
                  },
                  required: ['title', 'detail', 'priority'],
                },
                description: '3 poin rekomendasi konkret (priority: tinggi | sedang | normal).',
              },
              answer: {
                type: 'string',
                description: 'Jawaban langsung jika ada pertanyaan khusus pemilik, atau rekomendasi langkah pertama hari ini.',
              },
            },
            required: ['headline', 'summary', 'highlights', 'answer'],
          },
        },
      });

      const raw = interaction.output_text?.trim() || '';
      if (!raw) {
        res.status(502).json({ error: 'Ringkasan belum bisa dibuat sekarang. Coba sebentar lagi.' });
        return;
      }

      const parsed = JSON.parse(raw) as {
        headline?: unknown;
        summary?: unknown;
        highlights?: unknown[];
        answer?: unknown;
      };

      const highlights = Array.isArray(parsed.highlights)
        ? parsed.highlights
            .slice(0, 3)
            .filter((item) => item && typeof item === 'object')
            .map((item) => {
              const h = item as { title?: unknown; detail?: unknown; priority?: unknown };
              const rawPriority = toSafeText(h.priority, 'normal', 16).toLowerCase();
              const priority =
                rawPriority === 'tinggi' || rawPriority === 'sedang' ? rawPriority : 'normal';
              return {
                title: toSafeText(h.title, 'Catatan', 80),
                detail: toSafeText(h.detail, '', 320),
                priority,
              };
            })
        : [];

      res.json({
        headline: toSafeText(parsed.headline, 'Ringkasan penjualan siap dibaca', 140),
        summary: toSafeText(parsed.summary, '', 600),
        highlights,
        answer: toSafeText(parsed.answer, '', 600),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      const status =
        message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      // Log only status code, never customer/business payloads or upstream secrets.
      console.error(`Ringkasan penjualan gagal (status ${status}).`);
      const friendlyError =
        status === 429
          ? 'Layanan ringkasan sedang sibuk. Coba ulangi beberapa saat lagi.'
          : status === 403
            ? 'Fitur ringkasan sedang tidak bisa diakses saat ini.'
            : 'Maaf, ringkasan belum berhasil dimuat. Coba ulangi sebentar lagi.';
      res.status(status).json({ error: friendlyError });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 in middlewareMode still injects /@vite/client with a top-level
    // WebSocket connect call even when hmr/ws are false. Keep all exports
    // (updateStyle, removeStyle, createHotContext) intact without opening a socket.
    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed) {
          next();
          return;
        }
        const patched = transformed.code
          .replace(
            'console.debug("[vite] connecting...");',
            '/* WebSocket HMR disabled */',
          )
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* WebSocket HMR disabled */',
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;',
          );
        res.setHeader('Cache-Control', 'no-store');
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    const srcAssetsPath = path.resolve(distPath, 'src/assets');
    if (fs.existsSync(srcAssetsPath)) {
      app.use('/src/assets', express.static(srcAssetsPath));
    }
    const noCacheHeaders = (res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    };
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base === 'version.json' ||
            base.startsWith('workbox-')
          ) {
            noCacheHeaders(res);
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.get('*', (_req: Request, res: Response) => {
      noCacheHeaders(res);
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BizPOS server running at http://localhost:${PORT}`);
  });
}

void startServer();
