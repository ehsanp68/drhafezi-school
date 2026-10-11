// توابع مدیریت گالری تصاویر

const REPO = 'ehsanp68/drhafezi-school';
const BRANCH = 'main';

function checkAuth(request, env) {
  const auth = request.headers.get('Authorization');
  if (!auth || auth !== 'Bearer ' + env.PANEL_PASSWORD) return false;
  return true;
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
    
    const content = `---
title: "${data.title}"
description: "${data.description || ''}"
image: "${data.image}"
category: "${data.category}"
---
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
        message: `افزودن به گالری: ${data.title}`,
        content: base64,
        branch: BRANCH
      })
    });
    
    const result = await response.json();
    return new Response(JSON.stringify(result), {
      status: response.status,
      headers: { 'Content-Type': 'application/json' }
    });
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
    
    const getResp = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${BRANCH}`, {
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
        branch: BRANCH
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
      'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
