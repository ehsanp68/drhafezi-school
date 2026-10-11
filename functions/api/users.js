const REPO = 'ehsanp68/drhafezi-school';
const BRANCH = 'main';
const CONFIG_PATH = 'data/panel-config.json';

function checkAuth(request, env) {
  const auth = request.headers.get('Authorization');
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7);
}

async function getConfig(token) {
  try {
    const headers = {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'drhafezi-panel',
      'Authorization': `Bearer ${token}`
    };
    const resp = await fetch(`https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}?ref=${BRANCH}`, { headers });
    if (!resp.ok) {
      console.error('getConfig failed:', resp.status);
      return null;
    }
    const data = await resp.json();
    const content = decodeURIComponent(escape(atob(data.content)));
    return { config: JSON.parse(content), sha: data.sha };
  } catch (e) {
    console.error('getConfig error:', e);
    return null;
  }
}

async function saveConfig(token, sha, config) {
  try {
    const content = btoa(unescape(encodeURIComponent(JSON.stringify(config, null, 2))));
    const resp = await fetch(`https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'drhafezi-panel',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify({ 
        message: 'به‌روزرسانی پیکربندی پنل - مدیریت کاربران', 
        content, 
        sha, 
        branch: BRANCH 
      })
    });
    if (!resp.ok) {
      const errorText = await resp.text();
      console.error('saveConfig failed:', resp.status, errorText);
      return { error: `GitHub API error: ${resp.status}` };
    }
    return await resp.json();
  } catch (e) {
    console.error('saveConfig error:', e);
    return { error: e.message };
  }
}

// GET: لیست کاربران
export async function onRequestGet(context) {
  const { request, env } = context;
  const token = checkAuth(request, env);
  if (!token) return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401 });
  
  try {
    console.log('[USERS GET] Loading config...');
    const { config } = await getConfig(env.GH_TOKEN);
    if (!config) {
      return new Response(JSON.stringify({ error: 'فایل پیکربندی یافت نشد' }), { status: 500 });
    }
    const users = config.users.map(u => ({ username: u.username, name: u.name, role: u.role }));
    console.log('[USERS GET] Returning', users.length, 'users');
    return new Response(JSON.stringify({ users, settings: config.settings }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    console.error('[USERS GET] Error:', e);
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}

// POST: افزودن کاربر جدید
export async function onRequestPost(context) {
  const { request, env } = context;
  const token = checkAuth(request, env);
  if (!token) return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401 });
  
  try {
    const body = await request.json();
    const { username, password, name, role } = body;
    console.log('[USERS POST] Adding user:', username);
    
    const { config, sha } = await getConfig(env.GH_TOKEN);
    if (!config) {
      return new Response(JSON.stringify({ error: 'فایل پیکربندی یافت نشد' }), { status: 500 });
    }
    
    if (config.users.length >= (config.settings?.maxUsers || 10)) {
      return new Response(JSON.stringify({ error: 'حداکثر تعداد کاربران reached' }), { status: 400 });
    }
    
    if (config.users.find(u => u.username === username)) {
      return new Response(JSON.stringify({ error: 'این نام کاربری قبلاً وجود دارد' }), { status: 400 });
    }
    
    config.users.push({ username, password, name, role: role || 'editor' });
    console.log('[USERS POST] Saving config with new user...');
    const result = await saveConfig(env.GH_TOKEN, sha, config);
    
    if (result.error) {
      return new Response(JSON.stringify({ error: result.error }), { status: 500 });
    }
    
    console.log('[USERS POST] Success!');
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    console.error('[USERS POST] Error:', e);
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}

// PUT: تغییر رمز عبور
export async function onRequestPut(context) {
  const { request, env } = context;
  const token = checkAuth(request, env);
  if (!token) return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401 });
  
  try {
    const body = await request.json();
    const { username, oldPassword, newPassword } = body;
    console.log('[USERS PUT] Changing password for:', username);
    
    const { config, sha } = await getConfig(env.GH_TOKEN);
    if (!config) {
      return new Response(JSON.stringify({ error: 'فایل پیکربندی یافت نشد' }), { status: 500 });
    }
    
    const user = config.users.find(u => u.username === username);
    if (!user) return new Response(JSON.stringify({ error: 'کاربر یافت نشد' }), { status: 404 });
    
    if (user.password !== oldPassword) {
      return new Response(JSON.stringify({ error: 'رمز عبور فعلی اشتباه است' }), { status: 400 });
    }
    
    user.password = newPassword;
    console.log('[USERS PUT] Saving config with new password...');
    const result = await saveConfig(env.GH_TOKEN, sha, config);
    
    if (result.error) {
      return new Response(JSON.stringify({ error: result.error }), { status: 500 });
    }
    
    console.log('[USERS PUT] Success!');
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    console.error('[USERS PUT] Error:', e);
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}

// DELETE: حذف کاربر
export async function onRequestDelete(context) {
  const { request, env } = context;
  const token = checkAuth(request, env);
  if (!token) return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401 });
  
  try {
    const url = new URL(request.url);
    const username = url.searchParams.get('username');
    console.log('[USERS DELETE] Deleting user:', username);
    
    const { config, sha } = await getConfig(env.GH_TOKEN);
    if (!config) {
      return new Response(JSON.stringify({ error: 'فایل پیکربندی یافت نشد' }), { status: 500 });
    }
    
    const beforeLength = config.users.length;
    config.users = config.users.filter(u => u.username !== username);
    const afterLength = config.users.length;
    
    if (beforeLength === afterLength) {
      return new Response(JSON.stringify({ error: 'کاربر یافت نشد' }), { status: 404 });
    }
    
    console.log('[USERS DELETE] Saving config without user...');
    const result = await saveConfig(env.GH_TOKEN, sha, config);
    
    if (result.error) {
      return new Response(JSON.stringify({ error: result.error }), { status: 500 });
    }
    
    console.log('[USERS DELETE] Success!');
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    console.error('[USERS DELETE] Error:', e);
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
