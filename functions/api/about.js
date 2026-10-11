const REPO = 'ehsanp68/drhafezi-school';
const BRANCH = 'main';
const FILE_PATH = 'data/about.json';

function checkAuth(request, env) {
  const auth = request.headers.get('Authorization');
  return auth && auth === 'Bearer ' + env.PANEL_PASSWORD;
}

async function getFile(token) {
  const headers = { 'Accept': 'application/vnd.github+json', 'User-Agent': 'drhafezi-panel' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const resp = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE_PATH}?ref=${BRANCH}`, { headers });
  if (!resp.ok) return { content: '{}', sha: null };
  const data = await resp.json();
  const content = decodeURIComponent(escape(atob(data.content)));
  return { content, sha: data.sha };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401 });
  }
  try {
    const { content } = await getFile(env.GH_TOKEN);
    return new Response(content, {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}

export async function onRequestPut(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401 });
  }
  try {
    const newContent = await request.text();
    JSON.parse(newContent); // اعتبارسنجی JSON
    const { sha } = await getFile(env.GH_TOKEN);
    const base64 = btoa(unescape(encodeURIComponent(newContent)));
    const body = { message: 'به‌روزرسانی صفحه درباره ما از پنل', content: base64, branch: BRANCH };
    if (sha) body.sha = sha;
    const resp = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE_PATH}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${env.GH_TOKEN}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'drhafezi-panel',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify(body)
    });
    const result = await resp.json();
    return new Response(JSON.stringify(result), {
      status: resp.status,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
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
