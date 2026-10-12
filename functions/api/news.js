// توابع افزودن و حذف خبر - شاخه‌هوشمند
const REPO = 'ehsanp68/drhafezi-school';

function getBranch(context) {
  if (context.env && context.env.CF_PAGES_BRANCH) return context.env.CF_PAGES_BRANCH;
  try {
    const url = context.request ? new URL(context.request.url) : null;
    if (url && (url.hostname.includes('-preview.pages.dev') || url.hostname.includes('dev.'))) return 'dev';
  } catch (e) {}
  return 'main';
}

function checkAuth(request, env) {
  const auth = request.headers.get('Authorization');
  if (!auth || auth !== 'Bearer ' + env.PANEL_PASSWORD) return false;
  return true;
}

function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function invalidDateResponse() {
  return new Response(JSON.stringify({ error: 'تاریخ باید به‌صورت میلادی معتبر و در قالب YYYY-MM-DD ارسال شود' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' }
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }
  try {
    const data = await request.json();
    if (!data || !isIsoDate(data.date)) return invalidDateResponse();
    const slug = Date.now().toString();
    const path = `content/news/${slug}.md`;
    const content = `---
title: "${data.title}"
date: ${data.date}
category: "${data.category}"
image: "${data.image || ''}"
summary: "${data.summary || ''}"
grades: "${data.grades || ''}"
---

${data.content}
`;
    const base64 = btoa(unescape(encodeURIComponent(content)));
    const response = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${env.GH_TOKEN}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'drhafezi-panel',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify({
        message: `افزودن خبر جدید: ${data.title}`,
        content: base64,
        branch: getBranch(context)
      })
    });
    const result = await response.json();
    return new Response(JSON.stringify(result), { status: response.status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401 });
  }
  try {
    const url = new URL(request.url);
    const filename = url.searchParams.get('file');
    if (!filename) {
      return new Response(JSON.stringify({ error: 'نام فایل مشخص نشده' }), { status: 400 });
    }
    const path = `content/news/${filename}`;
    const getResp = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${getBranch(context)}`, {
      headers: {
        'Authorization': `Bearer ${env.GH_TOKEN}`,
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'drhafezi-panel'
      }
    });
    if (!getResp.ok) {
      return new Response(JSON.stringify({ error: 'فایل پیدا نشد' }), { status: 404 });
    }
    const fileInfo = await getResp.json();
    const delResp = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${env.GH_TOKEN}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'drhafezi-panel'
      },
      body: JSON.stringify({
        message: `حذف خبر: ${filename}`,
        sha: fileInfo.sha,
        branch: getBranch(context)
      })
    });
    const result = await delResp.json();
    return new Response(JSON.stringify(result), { status: delResp.status, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}


export async function onRequestPut(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }
  try {
    const url = new URL(request.url);
    const filename = url.searchParams.get('file');
    if (!filename) {
      return new Response(JSON.stringify({ error: 'نام فایل مشخص نشده' }), { status: 400 });
    }
    const data = await request.json();
    if (!data || !isIsoDate(data.date)) return invalidDateResponse();
    const path = `content/news/${filename}`;
    const content = `---
title: "${data.title}"
date: ${data.date}
category: "${data.category}"
image: "${data.image || ''}"
summary: "${data.summary || ''}"
grades: "${data.grades || ''}"
---

${data.content}
`;
    const base64 = btoa(unescape(encodeURIComponent(content)));
    // گرفتن SHA فعلی
    const getResp = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${getBranch(context)}`, {
      headers: {
        'Authorization': `Bearer ${env.GH_TOKEN}`,
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'drhafezi-panel'
      }
    });
    if (!getResp.ok) {
      return new Response(JSON.stringify({ error: 'فایل پیدا نشد' }), { status: 404 });
    }
    const fileInfo = await getResp.json();
    // آپدیت
    const putResp = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${env.GH_TOKEN}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'drhafezi-panel',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify({
        message: `ویرایش خبر: ${data.title}`,
        content: base64,
        sha: fileInfo.sha,
        branch: getBranch(context)
      })
    });
    const result = await putResp.json();
    return new Response(JSON.stringify(result), { status: putResp.status, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
