const REPO = 'ehsanp68/drhafezi-school';
const BRANCH = 'main';
const CONFIG_PATH = 'data/panel-config.json';

async function getConfig(token) {
  try {
    const headers = {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'drhafezi-panel'
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    
    const resp = await fetch(`https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}?ref=${BRANCH}`, { headers });
    if (!resp.ok) return null;
    
    const data = await resp.json();
    const content = decodeURIComponent(escape(atob(data.content)));
    return { config: JSON.parse(content), sha: data.sha };
  } catch (e) {
    return null;
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  
  try {
    const body = await request.json();
    const username = body.username || 'admin';
    const password = body.password;
    
    if (!password) {
      return new Response(JSON.stringify({ success: false, error: 'رمز عبور الزامی است' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // روش ۱: بررسی از فایل config (اگر وجود داشته باشد)
    const configData = await getConfig(env.GH_TOKEN);
    if (configData && configData.config.users) {
      const user = configData.config.users.find(u => u.username === username && u.password === password);
      if (user) {
        const token = btoa(`${username}:${Date.now()}`);
        return new Response(JSON.stringify({ 
          success: true, 
          token,
          user: { username: user.username, name: user.name, role: user.role }
        }), {
          headers: { 
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          }
        });
      }
    }
    
    // روش ۲: Fallback به روش قدیمی (فقط رمز عبور)
    if (password === env.PANEL_PASSWORD) {
      const token = btoa(`admin:${Date.now()}`);
      return new Response(JSON.stringify({ 
        success: true, 
        token,
        user: { username: 'admin', name: 'مدیر سیستم', role: 'admin' }
      }), {
        headers: { 
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }
    
    return new Response(JSON.stringify({ success: false, error: 'نام کاربری یا رمز عبور اشتباه است' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
