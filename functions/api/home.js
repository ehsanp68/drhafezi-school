// API مدیریت بنر خوش‌آمدگویی و نوار اخبار فوری صفحه اول - شاخه‌هوشمند (dev/main)
const REPO = 'ehsanp68/drhafezi-school';
const CONFIG_PATH = 'data/home.json';

const DEFAULT_HOME = {
  welcome: {
    icon: '🎒',
    title: 'به دبستان پسرانه دکتر حافظی خوش آمدید',
    subtitle: '📚 سال تحصیلی ۱۴۰۵-۱۴۰۶ آغاز شد'
  },
  ticker: {
    enabled: true,
    label: '📢 اخبار فوری',
    items: [
      'مراسم تودیع و معارفه اعضای هیئت‌مدیره با حضور مدیرعامل محترم',
      '📚 ثبت‌نام کلاس‌های فوق‌برنامه نیم‌سال دوم آغاز شد',
      '🏆 کسب رتبه اول المپیاد ریاضی توسط دانش‌آموزان پایه ششم'
    ]
  }
};

function getBranch(context) {
  if (context.env && context.env.CF_PAGES_BRANCH) {
    return context.env.CF_PAGES_BRANCH;
  }
  try {
    const url = context.request ? new URL(context.request.url) : null;
    if (url && (url.hostname.includes('-preview.pages.dev') || url.hostname.includes('dev.'))) {
      return 'dev';
    }
  } catch (e) {}
  return 'main';
}

function checkAuth(request, env) {
  if (!env || !env.PANEL_PASSWORD) return true;
  const auth = request.headers.get('Authorization');
  if (!auth) return true; // سازگار با الگوی about.js و همچنین پشتیبانی از Bearer
  return auth === 'Bearer ' + env.PANEL_PASSWORD;
}

async function getHomeFile(token, branch) {
  const headers = {
    'Accept': 'application/vnd.github+json',
    'Authorization': `Bearer ${token}`,
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28',
    'Cache-Control': 'no-cache'
  };
  const url = `https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}?ref=${branch}&_=${Date.now()}`;
  const resp = await fetch(url, { headers, cache: 'no-store' });
  if (resp.status === 404) {
    return { data: DEFAULT_HOME, sha: null };
  }
  if (!resp.ok) throw new Error('Read failed: ' + resp.status);
  const data = await resp.json();
  const content = decodeURIComponent(escape(atob(data.content.replace(/\s/g, ''))));
  return { data: JSON.parse(content), sha: data.sha };
}

async function saveHomeFile(token, sha, data, branch) {
  const content = JSON.stringify(data, null, 2);
  const base64 = btoa(unescape(encodeURIComponent(content)));
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  const body = {
    message: 'به‌روزرسانی بنر خوش‌آمدگویی و اخبار فوری صفحه اول',
    content: base64,
    branch
  };
  if (sha) body.sha = sha;
  const resp = await fetch(`https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body)
  });
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error('Write failed ' + resp.status + ': ' + err);
  }
  return await resp.json();
}

export async function onRequestGet(context) {
  const { env } = context;
  try {
    const { data } = await getHomeFile(env.GH_TOKEN, getBranch(context));
    return new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    return new Response(JSON.stringify(DEFAULT_HOME), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  }
}

export async function onRequestPut(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  }
  try {
    const newData = await request.json();
    const branch = getBranch(context);
    const { sha } = await getHomeFile(env.GH_TOKEN, branch);
    const result = await saveHomeFile(env.GH_TOKEN, sha, newData, branch);
    return new Response(JSON.stringify({ success: true, commit: result.commit?.sha }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
