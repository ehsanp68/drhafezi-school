// API دریافت و ویرایش اطلاعات تماس و ساعات کاری مدرسه
const REPO = 'ehsanp68/drhafezi-school';
const CONFIG_PATH = 'data/contact.json';

const DEFAULT_CONTACT = {
  address: 'تهران - خیابان آذربایجان - خیابان قصرالدشت - خیابان طوس - کوچه شهید حسینی فاتح - بن بست مدرسه - مدرسه دکتر حافظی',
  phone: '02166873363',
  email: 'info@drhafezi-school.ir',
  hours: 'شنبه تا چهارشنبه: ۷:۳۰ الی ۱۴:۰۰\nپنج‌شنبه و جمعه: تعطیل'
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

function getBranch(context) {
  if (context.env && context.env.CF_PAGES_BRANCH) return context.env.CF_PAGES_BRANCH;
  try {
    const url = context.request ? new URL(context.request.url) : null;
    if (url && (url.hostname.includes('-preview.pages.dev') || url.hostname.includes('dev.'))) return 'dev';
  } catch (e) {}
  return 'main';
}

function checkAuth(request, env) {
  return Boolean(
    env && env.PANEL_PASSWORD &&
    request.headers.get('Authorization') === 'Bearer ' + env.PANEL_PASSWORD
  );
}

function toAsciiDigits(value) {
  return String(value).replace(/[\u06f0-\u06f9\u0660-\u0669]/g, function (digit) {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

function contactFromFile(value) {
  const data = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    address: typeof data.address === 'string' ? data.address : DEFAULT_CONTACT.address,
    phone: typeof data.phone === 'string' ? toAsciiDigits(data.phone) : DEFAULT_CONTACT.phone,
    email: typeof data.email === 'string' ? data.email : DEFAULT_CONTACT.email,
    hours: typeof data.hours === 'string' ? data.hours : DEFAULT_CONTACT.hours
  };
}

function validateContact(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { error: 'اطلاعات تماس نامعتبر است' };
  }
  if (typeof value.address !== 'string' || typeof value.phone !== 'string' ||
      typeof value.email !== 'string' || typeof value.hours !== 'string') {
    return { error: 'همه فیلدها باید به‌صورت متن ارسال شوند' };
  }

  const contact = {
    address: value.address.trim(),
    phone: toAsciiDigits(value.phone.trim()),
    email: value.email.trim(),
    hours: value.hours.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join('\n')
  };

  if (!contact.address) return { error: 'وارد کردن نشانی مدرسه الزامی است' };
  if (contact.address.length > 500) return { error: 'نشانی مدرسه نباید بیشتر از ۵۰۰ نویسه باشد' };
  if (!contact.phone || !/[0-9]/.test(contact.phone)) return { error: 'شماره تلفن معتبر وارد کنید' };
  if (contact.phone.length > 50) return { error: 'شماره تلفن بیش از اندازه طولانی است' };
  if (contact.email.length > 254 || (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))) {
    return { error: 'نشانی ایمیل معتبر وارد کنید یا فیلد را خالی بگذارید' };
  }
  if (!contact.hours) return { error: 'ساعات کاری را وارد کنید' };
  if (contact.hours.length > 1200) return { error: 'متن ساعات کاری نباید بیشتر از ۱۲۰۰ نویسه باشد' };

  return { data: contact };
}

async function getContactFile(token, branch) {
  const headers = {
    'Accept': 'application/vnd.github+json',
    'Authorization': `Bearer ${token}`,
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28',
    'Cache-Control': 'no-cache'
  };
  const url = `https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}?ref=${encodeURIComponent(branch)}&_=${Date.now()}`;
  const response = await fetch(url, { headers, cache: 'no-store' });
  if (response.status === 404) return { data: DEFAULT_CONTACT, sha: null };
  if (!response.ok) throw new Error('خواندن اطلاعات تماس از مخزن ناموفق بود (' + response.status + ')');

  const file = await response.json();
  const content = decodeURIComponent(escape(atob(String(file.content || '').replace(/\s/g, ''))));
  return { data: contactFromFile(JSON.parse(content)), sha: file.sha };
}

async function saveContactFile(token, sha, contact, branch) {
  const content = JSON.stringify(contact, null, 2);
  const base64 = btoa(unescape(encodeURIComponent(content)));
  const body = {
    message: 'به‌روزرسانی اطلاعات تماس و ساعات کاری مدرسه از پنل',
    content: base64,
    branch
  };
  if (sha) body.sha = sha;

  const response = await fetch(`https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'drhafezi-panel',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error('ذخیره اطلاعات تماس در مخزن ناموفق بود (' + response.status + ')');
  return response.json();
}

export async function onRequestGet(context) {
  const env = context.env || {};
  if (!env.GH_TOKEN) return jsonResponse({ error: 'دسترسی مخزن برای دریافت اطلاعات پیکربندی نشده است' }, 503);
  try {
    const { data } = await getContactFile(env.GH_TOKEN, getBranch(context));
    return jsonResponse(data);
  } catch (error) {
    return jsonResponse({ error: error.message || 'خطا در دریافت اطلاعات تماس' }, 500);
  }
}

export async function onRequestPut(context) {
  const { request, env = {} } = context;
  if (!env.PANEL_PASSWORD) return jsonResponse({ error: 'رمز پنل روی سرور پیکربندی نشده است' }, 503);
  if (!checkAuth(request, env)) return jsonResponse({ error: 'عدم دسترسی' }, 401);
  if (!env.GH_TOKEN) return jsonResponse({ error: 'دسترسی مخزن برای ذخیره‌سازی پیکربندی نشده است' }, 503);

  let submitted;
  try {
    submitted = await request.json();
  } catch (error) {
    return jsonResponse({ error: 'بدنه درخواست JSON معتبر نیست' }, 400);
  }
  const validation = validateContact(submitted);
  if (validation.error) return jsonResponse({ error: validation.error }, 400);

  try {
    const branch = getBranch(context);
    const { sha } = await getContactFile(env.GH_TOKEN, branch);
    const result = await saveContactFile(env.GH_TOKEN, sha, validation.data, branch);
    return jsonResponse({ success: true, commit: result.commit && result.commit.sha });
  } catch (error) {
    return jsonResponse({ error: error.message || 'خطا در ذخیره اطلاعات تماس' }, 500);
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    }
  });
}
