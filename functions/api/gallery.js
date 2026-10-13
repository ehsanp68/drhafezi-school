// توابع مدیریت گالری تصاویر - شاخه‌هوشمند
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

// ساخت محتوای Markdown یک تصویر؛ مقادیر به‌صورت رشته YAML امن escape می‌شوند
function yamlString(value) {
  const text = String(value === undefined || value === null ? '' : value)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
  return '"' + text + '"';
}

function buildGalleryMarkdown(data) {
  return `---
title: ${yamlString(data.title)}
description: ${yamlString(data.description)}
image: ${yamlString(data.image)}
category: ${yamlString(data.category)}
---
`;
}

function githubHeaders(env, json = false) {
  const headers = {
    'Authorization': `Bearer ${env.GH_TOKEN}`,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

function validGalleryData(data) {
  return data && typeof data.title === 'string' && data.title.trim() && typeof data.image === 'string' && data.image.trim();
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401 });
  }
  try {
    const data = await request.json();
    const slug = Date.now().toString();
    const path = `content/gallery/${slug}.md`;
    const content = buildGalleryMarkdown(data);
    const base64 = btoa(unescape(encodeURIComponent(content)));
    const response = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
      method: 'PUT',
      headers: githubHeaders(env, true),
      body: JSON.stringify({
        message: `افزودن به گالری: ${data.title}`,
        content: base64,
        branch: getBranch(context)
      })
    });
    const result = await response.json();
    return new Response(JSON.stringify(result), { status: response.status, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}

// ویرایش یک تصویر موجود گالری (همان نام فایل؛ ترتیب و آدرس صفحه حفظ می‌شود)
export async function onRequestPut(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401 });
  }
  try {
    const url = new URL(request.url);
    const filename = url.searchParams.get('file');
    if (!filename || !/^[\w.-]+\.md$/.test(filename)) {
      return new Response(JSON.stringify({ error: 'نام فایل نامعتبر است' }), { status: 400 });
    }
    const data = await request.json();
    if (!validGalleryData(data)) {
      return new Response(JSON.stringify({ error: 'عنوان و تصویر را وارد کنید' }), { status: 400 });
    }
    const branch = getBranch(context);
    const path = `content/gallery/${filename}`;
    const getResp = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${branch}`, {
      headers: githubHeaders(env)
    });
    if (!getResp.ok) {
      return new Response(JSON.stringify({ error: 'فایل پیدا نشد' }), { status: 404 });
    }
    const fileInfo = await getResp.json();
    const content = buildGalleryMarkdown(data);
    const base64 = btoa(unescape(encodeURIComponent(content)));
    const response = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
      method: 'PUT',
      headers: githubHeaders(env, true),
      body: JSON.stringify({
        message: `ویرایش تصویر گالری: ${data.title}`,
        content: base64,
        sha: fileInfo.sha,
        branch
      })
    });
    const result = await response.json();
    return new Response(JSON.stringify(result), { status: response.status, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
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
    const path = `content/gallery/${filename}`;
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
        'User-Agent': 'drhafezi-panel'
      },
      body: JSON.stringify({
        message: `حذف از گالری: ${filename}`,
        sha: fileInfo.sha,
        branch: getBranch(context)
      })
    });
    const result = await delResp.json();
    return new Response(JSON.stringify(result), { status: delResp.status });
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
