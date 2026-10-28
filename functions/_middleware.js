// Retire the old Rubino login even if an old asset or SPA fallback still exists.
export async function onRequest(context) {
  let pathname = new URL(context.request.url).pathname;
  try {
    pathname = decodeURIComponent(pathname);
  } catch (_) {
    // A malformed escape cannot be a valid legacy route.
  }

  if (/^\/rubino(?:\/|$)/i.test(pathname)) {
    return new Response('Gone', {
      status: 410,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex'
      }
    });
  }

  return context.next();
}
