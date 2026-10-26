// پراکسی Pages Functions: درخواست‌های /rubino/* سایت را به سرور پنل هدایت می‌کند.
//
// چرا لازم است؟ سایت روی Cloudflare Pages است و سرور پنل جایی بیرون از
// Cloudflare (یک VPS ایرانی یا کامپیوتر خودتان با Cloudflare Tunnel) اجرا
// می‌شود. این تابع باعث می‌شود نشانی drhafezi-school.ir/rubino همان پنل باشد.
//
// تنظیم لازم در Cloudflare Pages → Settings → Environment variables:
//   RUBINO_PANEL_URL = https://panel-host:8787   (بدون / در انتها)
//
// نکته: خودِ سرور پنل باید BASEPATH=/rubino داشته باشد تا مسیرها یکی بمانند.

export async function onRequest(context) {
  const { request, env } = context;
  const base = String(env.RUBINO_PANEL_URL || '').replace(/\/+$/, '');

  if (!base) {
    return new Response(
      'پنل روبینو هنوز تنظیم نشده است. متغیر RUBINO_PANEL_URL را در تنظیمات Cloudflare Pages اضافه کنید.',
      { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
    );
  }

  const incoming = new URL(request.url);
  const target = base + incoming.pathname + incoming.search;

  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('cf-connecting-ip');
  headers.delete('cf-ipcountry');
  headers.delete('cf-ray');
  headers.delete('cf-visitor');
  headers.set('X-Forwarded-Host', incoming.host);
  headers.set('X-Forwarded-Proto', incoming.protocol.replace(':', ''));

  const init = {
    method: request.method,
    headers,
    redirect: 'manual',
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  let upstream;
  try {
    upstream = await fetch(target, init);
  } catch (err) {
    return new Response(
      'سرور پنل روبینو در دسترس نیست. اتصال سرور (VPS/Tunnel) را بررسی کنید.\n' + (err && err.message ? err.message : ''),
      { status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
    );
  }

  const outHeaders = new Headers(upstream.headers);
  outHeaders.delete('content-encoding');
  outHeaders.delete('content-length');
  outHeaders.delete('transfer-encoding');

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
}
