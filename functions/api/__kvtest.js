// ⚠️ فایل موقت عیب‌یابی — قبل از ادغام در شاخه اصلی حذف می‌شود.
// با ?key=<secret> اطلاعات پیوندهای ذخیره‌سازی را برمی‌گرداند و یک کلید آزمایشی می‌نویسد/می‌خواند.
const DIAG_KEY = 'diag-probe:';

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

export async function onRequestGet(context) {
  const { request, env = {} } = context;
  const url = new URL(request.url);
  if (url.searchParams.get('key') !== 'arena-diag-2026-10-13') return json({ error: 'not found' }, 404);

  const info = { envKeys: Object.keys(env).sort(), bindings: [], notes: [] };

  for (const name of Object.keys(env).sort()) {
    const value = env[name];
    if (!value || typeof value !== 'object') {
      info.notes.push(name + ': ' + typeof value);
      continue;
    }
    const binding = {
      name: name,
      ctor: value.constructor ? String(value.constructor.name) : 'unknown',
      methods: ['get', 'put', 'delete', 'getWithMetadata', 'list', 'createMultipartUpload', 'head', 'fetch', 'prepare', 'query']
        .filter(method => typeof value[method] === 'function')
    };
    if (typeof value.get === 'function' && typeof value.put === 'function') {
      const probeKey = DIAG_KEY + Date.now();
      try {
        await value.put(probeKey, 'hello');
        binding.put = 'ok';
      } catch (error) {
        binding.put = 'error: ' + (error && error.message);
      }
      try {
        const raw = await value.get(probeKey);
        if (raw === null) binding.get = 'null';
        else if (typeof raw === 'string') binding.get = 'string: ' + raw;
        else if (typeof raw.text === 'function') binding.get = 'body: ' + (await raw.text());
        else binding.get = 'other: ' + Object.prototype.toString.call(raw);
      } catch (error) {
        binding.get = 'error: ' + (error && error.message);
      }
      try {
        if (typeof value.getWithMetadata === 'function') {
          const withMeta = await value.getWithMetadata(probeKey);
          binding.getWithMetadata = withMeta ? typeof withMeta.value : 'null';
        }
      } catch (error) {
        binding.getWithMetadata = 'error: ' + (error && error.message);
      }
      try {
        if (typeof value.list === 'function') {
          const listed = await value.list({ prefix: 'drhafezi-site-visits' });
          const keys = listed.keys || listed.objects || [];
          binding.existingKeys = keys.map(entry => entry.name || entry.key).slice(0, 20);
        }
      } catch (error) {
        binding.list = 'error: ' + (error && error.message);
      }
      try {
        await value.delete(probeKey);
        binding.delete_probe = 'ok';
      } catch (error) {
        binding.delete_probe = 'error: ' + (error && error.message);
      }
    }
    info.bindings.push(binding);
  }

  return json(info);
}
