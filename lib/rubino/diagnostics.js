// ─────────────────────────────────────────────────────────────────────────────
// lib/rubino/diagnostics.js — بررسی تشخیصی مسیر شبکهٔ سرور پنل تا روبیکا/روبینو
//
// این ماژول هیچ شماره، کد، auth یا فایلی نمی‌فرستد؛ فقط درخواست‌های آزمایشی
// بی‌خطر به مراکز داده می‌زند تا مشخص شود:
//   • کشف نشانی DC (getdcmess) کار می‌کند یا نه،
//   • کدام DC از مسیر مستقیم Cloudflare پاسخ می‌دهد،
//   • اگر مسیر جایگزین (سرور مدرسه) تنظیم شده باشد، از آن مسیر چه پاسخی می‌آید،
//   • و در نهایت، آیا خروجی Cloudflare به روبیکا «کاملاً بسته» است یا نه.
// خروجی برای نمایش مستقیم در پنل طراحی شده است.
// ─────────────────────────────────────────────────────────────────────────────
import {
  CLIENTS,
  DC_FALLBACKS,
  USER_AGENT,
  dcMemoryState,
  dcSettings,
  discoverDataCenters,
  hostOf,
} from './protocol.js';
import { classifyNetworkError, networkKindLabel, rubikaFetchDetailed, transportInfo } from './transport.js';

const RUBINO_HOST_COUNT = 10;
const RUBINO_HOSTS = Array.from({ length: RUBINO_HOST_COUNT }, (_, index) => `https://rubino${index + 1}.iranlms.ir/`);
const SCOPES = {
  quick: { dcLimit: 3, rubinoLimit: 6, timeoutMs: 4000 },
  full: { dcLimit: 5, rubinoLimit: RUBINO_HOST_COUNT, timeoutMs: 4500 },
};
const CONCURRENCY = 5;

const RELAY_REASON_LABELS = {
  'url-missing': 'RUBINO_UPSTREAM_URL تنظیم نشده است.',
  'url-invalid': 'RUBINO_UPSTREAM_URL یک نشانی معتبر نیست.',
  'url-insecure': 'RUBINO_UPSTREAM_URL باید با https باشد (یا در اجرای محلی، localhost).',
  'token-missing': 'RUBINO_UPSTREAM_TOKEN تنظیم نشده یا کوتاه‌تر از ۳۲ نویسه است.',
};

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/** اجرای هم‌زمان محدود (Cloudflare Workers هم‌زمانی اتصال‌ها را محدود می‌کند). */
async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function probeBase(target, kind, url) {
  return {
    target,
    kind,
    url,
    host: hostOf(url),
    via: 'direct',
    ok: false,
    reachable: false,
    protocol: false,
    networkBlocked: true,
    httpStatus: 0,
    latencyMs: 0,
    statusDet: null,
    statusText: 'بررسی نشد',
    error: null,
  };
}

/** یک درخواست آزمایشی به DC روبیکا (بستهٔ نامعتبر، ولی معتبر از نظر قالب). */
async function probeDataCenter(env, url, timeoutMs, via = 'auto') {
  const probe = probeBase('dc', 'data-center', url);
  const started = nowMs();
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
    Origin: `https://${CLIENTS.web.package}`,
    Referer: `https://${CLIENTS.web.package}/`,
  };
  try {
    const { response, via: usedVia } = await rubikaFetchDetailed(
      env,
      url,
      { method: 'POST', headers, body: JSON.stringify({ api_version: '6', method: 'getDCs' }), redirect: 'error' },
      { timeoutMs, via }
    );
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    probe.via = usedVia;
    probe.latencyMs = Math.round(nowMs() - started);
    probe.httpStatus = response.status;
    probe.reachable = true;
    probe.protocol = Boolean(json);
    probe.ok = Boolean(json);
    probe.networkBlocked = false;
    probe.statusDet = (json && (json.status_det || json.status)) || null;
    probe.statusText = json
      ? `پاسخ داد${probe.statusDet ? ` (${probe.statusDet})` : ''}`
      : `پاسخ نامعتبر، نه JSON (HTTP ${response.status})`;
    return probe;
  } catch (err) {
    probe.via = (err && err.via) || 'direct';
    probe.latencyMs = Math.round(nowMs() - started);
    probe.httpStatus = (err && err.httpStatus) || 0;
    probe.kind = (err && err.kind) || classifyNetworkError(err);
    probe.error = (err && err.message) || String(err);
    probe.networkBlocked = true;
    probe.statusText = networkKindLabel(probe.kind);
    return probe;
  }
}

/** درخواست آزمایشی به میزبان روبینو؛ پاسخ INVALID_AUTH هم یعنی مسیر باز است. */
async function probeRubinoHost(env, url, timeoutMs, via = 'auto') {
  const probe = probeBase('rubino', 'rubino', url);
  const started = nowMs();
  try {
    const { response, via: usedVia } = await rubikaFetchDetailed(
      env,
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'okhttp/3.12.1',
        },
        body: JSON.stringify({ api_version: '0', client: CLIENTS.android, method: 'getAppInfo', data: {} }),
        redirect: 'error',
      },
      { timeoutMs, via }
    );
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    probe.via = usedVia;
    probe.latencyMs = Math.round(nowMs() - started);
    probe.httpStatus = response.status;
    probe.reachable = true;
    probe.protocol = Boolean(json);
    probe.ok = Boolean(json);
    probe.networkBlocked = false;
    probe.statusDet = (json && (json.status_det || json.status)) || null;
    probe.statusText = json
      ? `پاسخ داد${probe.statusDet ? ` (${probe.statusDet})` : ''}`
      : `پاسخ نامعتبر، نه JSON (HTTP ${response.status})`;
    return probe;
  } catch (err) {
    probe.via = (err && err.via) || 'direct';
    probe.latencyMs = Math.round(nowMs() - started);
    probe.httpStatus = (err && err.httpStatus) || 0;
    probe.kind = (err && err.kind) || classifyNetworkError(err);
    probe.error = (err && err.message) || String(err);
    probe.networkBlocked = true;
    probe.statusText = networkKindLabel(probe.kind);
    return probe;
  }
}

function egressInfo(cf) {
  if (!cf || typeof cf !== 'object') return null;
  return {
    colo: cf.colo || null,
    country: cf.country || null,
    city: cf.city || null,
    asn: cf.asn || null,
    asOrganization: cf.asOrganization || null,
  };
}

function counts(probes, via, field = 'ok') {
  return probes.filter((probe) => probe.via === via && probe[field]).length;
}

/**
 * اجرای بررسی تشخیصی.
 * @param {object} env متغیرهای Cloudflare (KV لازم نیست)
 * @param {{ cf?: object, scope?: 'quick'|'full' }} options
 */
export async function runDiagnostics(env, { cf = null, scope = 'quick' } = {}) {
  const startedAt = nowMs();
  const preset = SCOPES[scope] || SCOPES.quick;
  const settings = dcSettings(env);
  const transport = transportInfo(env);

  // کشف DC و بررسی روبینو مستقل‌اند؛ هم‌زمان شروع می‌شوند تا صفحه سریع‌تر جواب بدهد.
  const discoveryPromise = discoverDataCenters(env, { forceRefresh: true, timeoutMs: preset.timeoutMs });
  const rubinoPromise = mapLimit(RUBINO_HOSTS.slice(0, preset.rubinoLimit), CONCURRENCY, (url) =>
    probeRubinoHost(env, url, preset.timeoutMs, 'direct')
  );

  const discovery = await discoveryPromise;
  const dcUrls = [...new Set([...discovery.urls, ...DC_FALLBACKS])].slice(0, preset.dcLimit);
  const [directDataCenters, directRubino] = await Promise.all([
    mapLimit(dcUrls, CONCURRENCY, (url) => probeDataCenter(env, url, preset.timeoutMs, 'direct')),
    rubinoPromise,
  ]);

  // مسیر جایگزین فقط وقتی جداگانه سنجیده می‌شود که مسیر مستقیم جواب نداده باشد؛
  // این‌طوری گزارش دقیقاً می‌گوید «مستقیم بسته است» یا «رله هم کار می‌کند».
  const relayReadyNow = Boolean(transport.relay && transport.relay.ready);
  let relayDataCenters = [];
  let relayRubino = [];
  if (relayReadyNow) {
    const relayTimeout = Math.min(preset.timeoutMs, 4000);
    const jobs = [];
    if (!directDataCenters.some((probe) => probe.ok)) {
      jobs.push(
        mapLimit(dcUrls, CONCURRENCY, (url) => probeDataCenter(env, url, relayTimeout, 'relay')).then((rows) => {
          relayDataCenters = rows;
        })
      );
    }
    if (!directRubino.some((probe) => probe.ok)) {
      jobs.push(
        mapLimit(RUBINO_HOSTS.slice(0, preset.rubinoLimit), CONCURRENCY, (url) => probeRubinoHost(env, url, relayTimeout, 'relay')).then(
          (rows) => {
            relayRubino = rows;
          }
        )
      );
    }
    await Promise.all(jobs);
  }

  const dataCenters = [...directDataCenters, ...relayDataCenters];
  const rubino = [...directRubino, ...relayRubino];

  const results = {
    ok: true,
    generatedAt: new Date().toISOString(),
    durationMs: Math.round(nowMs() - startedAt),
    scope: scope === 'full' ? 'full' : 'quick',
    transport,
    egress: egressInfo(cf),
    settings: {
      attemptTimeoutMs: settings.attemptTimeoutMs,
      maxAttempts: settings.maxAttempts,
      totalBudgetMs: settings.totalBudgetMs,
      probeTimeoutMs: preset.timeoutMs,
    },
    discovery: {
      ok: discovery.sources.some((source) => source.ok),
      usedFallback: discovery.usedFallback,
      discoveredAt: discovery.discoveredAt,
      fromCache: false,
      urls: discovery.urls,
      sources: discovery.sources.map((source) => ({
        label: source.label,
        host: source.host,
        via: source.via,
        ok: source.ok,
        networkBlocked: !source.ok && source.kind !== 'protocol',
        httpStatus: source.httpStatus,
        latencyMs: source.latencyMs,
        dcCount: source.urls.length,
        error: source.error,
        statusText: source.ok
          ? `${source.urls.length} مرکز داده پیدا شد`
          : source.httpStatus
            ? `پاسخ HTTP ${source.httpStatus} بدون نشانی DC`
            : networkKindLabel(source.kind || 'network'),
      })),
    },
    dataCenters,
    rubino,
    memory: dcMemoryState(),
  };

  const directDc = counts(dataCenters, 'direct');
  const relayDc = counts(dataCenters, 'relay');
  const directRubinoOk = counts(rubino, 'direct');
  const relayRubinoCount = counts(rubino, 'relay');
  const relayReady = relayReadyNow;

  results.counts = {
    directDataCenters: directDc,
    relayDataCenters: relayDc,
    directRubino: directRubinoOk,
    relayRubino: relayRubinoCount,
    probedDataCenters: dataCenters.length,
    probedRubino: rubino.length,
  };
  results.networkBlocked = directDc === 0 && directRubinoOk === 0;

  const recommendations = [];
  let verdict;
  let message;

  if (directDc > 0) {
    verdict = 'ok';
    message =
      `مسیر مستقیم Cloudflare به روبیکا باز است؛ ${directDc} از ${dataCenters.length} مرکز دادهٔ امتحان‌شده پاسخ معتبر داد. ` +
      'اتصال حساب و انتشار پست باید بدون مسیر جایگزین انجام شود.';
    if (relayReady) {
      recommendations.push('مسیر جایگزین تنظیم شده و در حالت fallback است؛ فقط وقتی مسیر مستقیم خطا داد استفاده می‌شود.');
    }
  } else if (relayDc > 0) {
    verdict = 'relay';
    message =
      'مسیر مستقیم Cloudflare به روبیکا پاسخ نداد، اما مسیر جایگزین (سرور مدرسه) پاسخ معتبر داد. ' +
      'پنل از همین مسیر استفاده می‌کند؛ اگر کند بود، سرور رله را بررسی کنید.';
    recommendations.push('برای پایداری بیشتر، وضعیت سرور رله (tools/rubino-relay.mjs) و گواهی TLS آن را پایش کنید.');
  } else {
    verdict = 'blocked';
    const relayReason = transport.relay && transport.relay.reason;
    if (!relayReady) {
      message =
        'خروجی سرورهای Cloudflare به مراکز دادهٔ روبیکا بسته است: هیچ DC و هیچ میزبان روبینویی پاسخ معتبر نداد. ' +
        'این وضعیت به شماره، کد پیامک یا حساب شما مربوط نیست. برای ادامه، مسیر جایگزین امن از سرور ایرانی مدرسه را تنظیم کنید.';
      if (transport.relay && transport.relay.configured) {
        recommendations.push(`تنظیمات مسیر جایگزین ناقص است: ${RELAY_REASON_LABELS[relayReason] || relayReason || 'نامشخص'}`);
      } else {
        recommendations.push(
          'روی سرور ایرانی مدرسه tools/rubino-relay.mjs را با یک RELAY_TOKEN تصادفی اجرا کنید (نمونهٔ systemd در README).'
        );
      }
      recommendations.push('در Cloudflare این سه متغیر را تعریف و Redeploy کنید: RUBINO_UPSTREAM_URL، RUBINO_UPSTREAM_TOKEN، RUBINO_UPSTREAM_MODE=fallback');
      recommendations.push('RUBINO_UPSTREAM_URL باید نشانی https رله باشد (مثلاً https://relay.drhafezi-school.ir/relay).');
    } else {
      message =
        'هم مسیر مستقیم Cloudflare و هم مسیر جایگزین بی‌پاسخ بودند. احتمالاً سرور رله خاموش است، توکن دو طرف یکی نیست یا سرور رله هم به روبیکا دسترسی ندارد.';
      recommendations.push('وضعیت سرویس رله را ببینید: curl -s https://<relay-host>/health');
      recommendations.push('لاگ سرور رله را برای خطای امضا (401) یا هدف غیرمجاز (400) بررسی کنید.');
      recommendations.push('مطمئن شوید RELAY_TOKEN در سرور و RUBINO_UPSTREAM_TOKEN در Cloudflare دقیقاً یکی است.');
    }
  }

  // اگر کشف DC هم از مسیر مستقیم شکست خورده باشد، یک نکتهٔ تکمیلی بدهیم.
  const directDiscovery = results.discovery.sources.filter((source) => source.via === 'direct' && source.ok).length;
  if (!directDiscovery && verdict === 'ok') {
    recommendations.push('کشف نشانی DC از مسیر مستقیم انجام نشد و از فهرست پشتیبان استفاده شد؛ اگر تکرار شد، دسترسی getdcmess را بررسی کنید.');
  }

  // آیکون وضعیت در رابط کاربری اضافه می‌شود؛ متن API بدون ایموجی می‌ماند.
  results.verdict = verdict;
  results.message = message;
  results.recommendations = recommendations;
  return results;
}
