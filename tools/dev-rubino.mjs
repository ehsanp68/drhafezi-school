#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// tools/dev-rubino.mjs — اجرای محلی پنل روبینو، بدون نیاز به Cloudflare
//
//   hugo -d public                  # ساخت سایت هوگو
//   node tools/dev-rubino.mjs       # http://localhost:8787/rubino/
//   RUBINO_MOCK=1 node tools/dev-rubino.mjs   # حالت نمایشی (رمز: demo1234)
//
// این ابزار همان فایل Cloudflare Pages Functions (functions/rubino/api) را
// اجرا می‌کند و یک فضای KV در حافظه می‌سازد؛ برای امتحان کد قبل از انتشار.
// با RUBINO_MOCK=1 رابط کاربری با دادهٔ نمونه نمایش داده می‌شود و هیچ درخواستی
// به روبینو نمی‌رود.
// ─────────────────────────────────────────────────────────────────────────────
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const MOCK = process.env.RUBINO_MOCK === '1';

class MemoryKV {
  constructor() {
    this.map = new Map();
  }
  async get(key, type) {
    const value = this.map.get(key);
    if (value === undefined) return null;
    return type === 'json' ? JSON.parse(value) : value;
  }
  async put(key, value) {
    this.map.set(key, String(value));
  }
  async delete(key) {
    this.map.delete(key);
  }
}

// رمز پنل روبینو جدا از رمز پنل سایت است؛ اگر RUBINO_PANEL_PASSWORD نباشد،
// همان قاعدهٔ تولید: PANEL_PASSWORD + '-rubino'
const PANEL_PASSWORD_INPUT =
  process.env.RUBINO_PANEL_PASSWORD ||
  (process.env.PANEL_PASSWORD ? process.env.PANEL_PASSWORD + '-rubino' : 'demo1234');

const env = {
  RUBINO_PANEL_PASSWORD: PANEL_PASSWORD_INPUT,
  SESSION_SECRET: process.env.SESSION_SECRET || 'local-dev-secret',
  RUBINO_KV: new MemoryKV(),
  // مسیر جایگزین و تنظیمات تلاش روی DCها هم از محیط خوانده می‌شوند تا بتوان
  // رفتار واقعی تولید را محلی آزمایش کرد (مثلاً با tools/rubino-relay.mjs).
  RUBINO_UPSTREAM_URL: process.env.RUBINO_UPSTREAM_URL || '',
  RUBINO_UPSTREAM_TOKEN: process.env.RUBINO_UPSTREAM_TOKEN || '',
  RUBINO_UPSTREAM_MODE: process.env.RUBINO_UPSTREAM_MODE || 'fallback',
  RUBINO_DC_TIMEOUT_MS: process.env.RUBINO_DC_TIMEOUT_MS || '',
  RUBINO_DC_ATTEMPTS: process.env.RUBINO_DC_ATTEMPTS || '',
  RUBINO_DC_BUDGET_MS: process.env.RUBINO_DC_BUDGET_MS || '',
  RUBINO_HARD_DEADLINE_MS: process.env.RUBINO_HARD_DEADLINE_MS || '',
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

let panelHandler = null;
async function handler() {
  if (!panelHandler) {
    const mod = await import(path.join(ROOT, 'functions/rubino/api/[[path]].js'));
    panelHandler = mod.onRequest;
  }
  return panelHandler;
}

function sendJson(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// ── دادهٔ نمونه برای حالت نمایشی ────────────────────────────────────────────
const mockState = {
  connected: false,
  profile: {
    id: 'mock-1',
    name: 'دبستان پسرانه دکتر حافظی',
    username: 'drhafezi_school',
    bio: 'آموزش و پرورش نسل آینده',
    followers: 1840,
    following: 96,
    posts: 3,
  },
  posts: [
    {
      id: 'p3',
      profileId: 'mock-1',
      caption: 'جشن آغاز سال تحصیلی جدید 🎒✨',
      isVideo: false,
      createdAt: Date.now() - 5 * 3600e3,
      likes: 214,
      comments: 12,
      views: 1520,
      shareLink: 'https://rubika.ir/post/mock3',
    },
    {
      id: 'p2',
      profileId: 'mock-1',
      caption: 'اردوی علمی پایهٔ پنجم — موزهٔ علوم 🧪',
      isVideo: true,
      createdAt: Date.now() - 30 * 3600e3,
      likes: 168,
      comments: 7,
      views: 980,
      shareLink: 'https://rubika.ir/post/mock2',
    },
    {
      id: 'p1',
      profileId: 'mock-1',
      caption: 'اطلاعیهٔ جلسهٔ اولیا و مربیان',
      isVideo: false,
      createdAt: Date.now() - 54 * 3600e3,
      likes: 92,
      comments: 21,
      views: 640,
      shareLink: 'https://rubika.ir/post/mock1',
    },
  ],
  stories: [{ id: 's1', type: 'Picture', createdAt: Date.now() - 2 * 3600e3, views: 312, duration: 15 }],
  comments: [
    { id: 'c1', author: 'مریم رضایی', text: 'خیلی عالی بود، دست‌تون درد نکنه 🌷', createdAt: Date.now() - 3600e3 },
    { id: 'c2', author: 'حسین کریمی', text: 'پسرم خیلی ذوق کرد، ممنون از کادر مدرسه', createdAt: Date.now() - 7200e3 },
  ],
};

async function mockApi(req, res, route, body) {
  const { signPanelToken, verifyPanelToken, checkPanelPassword, panelPasswordInfo } = await import(
    path.join(ROOT, 'lib/rubino/panel-store.js')
  );
  const json = (data, status) => sendJson(res, data, status);

  if (route === 'health') {
    const password = panelPasswordInfo(env);
    return json({
      ok: true,
      hasPassword: password.ready,
      passwordSource: password.source,
      passwordHint: password.hint,
      storeReady: true,
      sessionEncryption: 'AES-GCM',
      sessionSecretConfigured: true,
      maxUploadMB: 60,
      transport: { mode: env.RUBINO_UPSTREAM_URL ? 'fallback' : 'direct', direct: true, relay: { configured: Boolean(env.RUBINO_UPSTREAM_URL), ready: false, mode: 'fallback', host: null, reason: 'url-missing' } },
    });
  }

  if (route === 'login') {
    if (!checkPanelPassword(env, body && body.password)) return json({ error: 'رمز پنل اشتباه است.' }, 401);
    return json({ token: await signPanelToken(env, 12), expiresInHours: 12, storeReady: true });
  }

  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!(await verifyPanelToken(env, token))) {
    return json({ error: 'نشست پنل منقضی شده است.', code: 'PANEL_AUTH' }, 401);
  }

  const connectedSession = () => ({
    connected: true,
    phone: '989120000000',
    connectedAt: new Date().toISOString(),
    profileId: 'mock-1',
    profiles: [mockState.profile],
    accountName: mockState.profile.name,
  });

  if (route === 'diagnostics') {
    return json({
      ok: true,
      generatedAt: new Date().toISOString(),
      scope: 'quick',
      verdict: 'ok',
      networkBlocked: false,
      message: '🧪 حالت نمایشی: نتیجهٔ واقعی شبکه ارزیابی نشده است.',
      recommendations: ['برای بررسی واقعی، بدون RUBINO_MOCK اجرا کنید.'],
      transport: { mode: 'direct', direct: true, relay: { configured: false, ready: false, mode: 'fallback', host: null, reason: 'url-missing' } },
      egress: null,
      settings: { attemptTimeoutMs: 8000, maxAttempts: 3, totalBudgetMs: 22000, probeTimeoutMs: 4000 },
      discovery: { ok: true, usedFallback: false, discoveredAt: new Date().toISOString(), urls: ['https://messengerg2c3.iranlms.ir/'], sources: [] },
      dataCenters: [
        { target: 'dc', kind: 'data-center', host: 'messengerg2c3.iranlms.ir', url: 'https://messengerg2c3.iranlms.ir/', via: 'direct', ok: true, reachable: true, protocol: true, networkBlocked: false, httpStatus: 200, latencyMs: 180, statusDet: 'INVALID_INPUT', statusText: 'پاسخ داد (INVALID_INPUT)', error: null },
      ],
      rubino: [
        { target: 'rubino', kind: 'rubino', host: 'rubino1.iranlms.ir', url: 'https://rubino1.iranlms.ir/', via: 'direct', ok: true, reachable: true, protocol: true, networkBlocked: false, httpStatus: 200, latencyMs: 210, statusDet: 'INVALID_AUTH', statusText: 'پاسخ داد (INVALID_AUTH)', error: null },
      ],
      counts: { directDataCenters: 1, relayDataCenters: 0, directRubino: 1, relayRubino: 0, probedDataCenters: 1, probedRubino: 1 },
      memory: { lastGoodDc: null, discoveredAt: null, cachedUrls: [], usedFallback: false },
    });
  }
  if (route === 'session') return json(mockState.connected ? connectedSession() : { connected: false, storeReady: true });
  if (route === 'connect/send-code') return json({ ok: true, challengeId: 'mock-challenge', phone: '989120000000', expiresInSeconds: 600 });
  if (route === 'connect/verify' || route === 'connect/session') {
    mockState.connected = true;
    return json({ ok: true, session: connectedSession() });
  }
  if (route === 'disconnect') {
    mockState.connected = false;
    return json({ ok: true, session: { connected: false } });
  }
  if (route === 'profile') {
    if (req.method === 'PUT' && body) Object.assign(mockState.profile, body);
    return json({ profile: mockState.profile });
  }
  if (route === 'profiles') {
    return json({ profiles: [mockState.profile], activeProfileId: 'mock-1', session: connectedSession() });
  }
  if (route === 'profiles/select') return json({ ok: true, session: connectedSession() });
  if (route === 'posts') {
    if (req.method === 'POST') {
      const post = {
        id: 'mock-' + Date.now(),
        profileId: 'mock-1',
        caption: (body && body.caption) || '',
        isVideo: false,
        createdAt: Date.now(),
        likes: 0,
        comments: 0,
        views: 0,
        shareLink: 'https://rubika.ir/post/mock',
      };
      mockState.posts.unshift(post);
      return json({ ok: true, post });
    }
    return json({ posts: mockState.posts });
  }
  if (route === 'stories') {
    if (req.method === 'POST') {
      const story = { id: 'mock-s' + Date.now(), type: 'Picture', createdAt: Date.now(), views: 0, duration: 15 };
      mockState.stories.unshift(story);
      return json({ ok: true, story });
    }
    return json({ stories: mockState.stories });
  }
  if (route === 'comments') {
    if (req.method === 'POST') {
      mockState.comments.unshift({
        id: 'c' + Date.now(),
        author: mockState.profile.name,
        text: (body && body.text) || '',
        createdAt: Date.now(),
      });
      return json({ ok: true, result: { ok: true } });
    }
    return json({ comments: mockState.comments });
  }
  if (route === 'like') return json({ ok: true, result: { ok: true } });
  return json({ error: 'مسیر پیدا نشد' }, 404);
}

function serveStatic(res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const filePath = path.join(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR)) return false;

  for (const candidate of [filePath, filePath + '/index.html']) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const ext = path.extname(candidate).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(candidate).pipe(res);
      return true;
    }
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (pathname.startsWith('/rubino/api')) {
      const route = pathname.replace(/^\/rubino\/api\/?/, '').replace(/\/+$/, '');
      const raw = await readBody(req);

      if (MOCK) {
        let body = null;
        const contentType = req.headers['content-type'] || '';
        if (raw.length && contentType.includes('application/json')) {
          try {
            body = JSON.parse(raw.toString('utf8'));
          } catch {
            body = null;
          }
        } else if (raw.length && contentType.includes('multipart/form-data')) {
          const form = await new Response(raw, { headers: { 'content-type': contentType } }).formData();
          body = { caption: form.get('caption') };
        }
        return mockApi(req, res, route, body);
      }

      const init = { method: req.method, headers: req.headers };
      if (raw.length) init.body = raw;
      const request = new Request(url.toString(), init);
      const response = await (await handler())({ request, env });
      res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }

    if (pathname === '/rubino') {
      res.writeHead(308, { Location: '/rubino/' });
      return res.end();
    }

    if (!fs.existsSync(PUBLIC_DIR)) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('پوشهٔ public وجود ندارد. اول `hugo -d public` را اجرا کنید.');
    }

    if (serveStatic(res, pathname)) return;

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('صفحه پیدا نشد');
  } catch (err) {
    console.error('[dev-rubino]', err);
    if (!res.headersSent) sendJson(res, { error: err.message || 'خطای سرور' }, 500);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n✅ پنل روبینو: http://localhost:${PORT}/rubino/`);
  console.log(`🔑 رمز پنل روبینو: ${env.RUBINO_PANEL_PASSWORD}`);
  if (MOCK) console.log('🧪 حالت نمایشی: هیچ درخواستی به روبینو ارسال نمی‌شود.');
});
