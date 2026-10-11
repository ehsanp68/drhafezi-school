const REPO = 'ehsanp68/drhafezi-school';
const BRANCH = 'main';
const CONFIG_PATH = 'data/panel-config.json';

async function getConfigFresh(token) {
  try {
    const headers = {
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${token}`,
      'User-Agent': 'drhafezi-panel',
      'X-GitHub-Api-Version': '2022-11-28',
      'Cache-Control': 'no-cache'
    };
    const url = `https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}?ref=${BRANCH}&_=${Date.now()}`;
    const resp = await fetch(url, { headers, cache: 'no-store' });
    if (!resp.ok) { console.error('[AUTH] read failed', resp.status); return null; }
    const data = await resp.json();
    return JSON.parse(decodeURIComponent(escape(atob(data.content))));
  } catch (e) { console.error('[AUTH] err', e); return null; }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const body = await request.json();
    const username = (body.username || 'admin').trim();
    const password = body.password;
    if (!password) return new Response(JSON.stringify({ success:false, error:'رمز عبور الزامی است' }), { status:400, headers:{'Content-Type':'application/json'} });

    const config = await getConfigFresh(env.GH_TOKEN);
    if (config && Array.isArray(config.users)) {
      console.log('[AUTH] fresh users:', config.users.map(u=>u.username));
      const user = config.users.find(u => u.username === username && u.password === password);
      if (user) return new Response(JSON.stringify({ success:true, user:{username:user.username,name:user.name,role:user.role} }), { headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'} });
    }
    if (username === 'admin' && env.PANEL_PASSWORD && password === env.PANEL_PASSWORD) {
      return new Response(JSON.stringify({ success:true, user:{username:'admin',name:'مدیر سیستم',role:'admin'} }), { headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'} });
    }
    return new Response(JSON.stringify({ success:false, error:'نام کاربری یا رمز عبور اشتباه است' }), { status:401, headers:{'Content-Type':'application/json'} });
  } catch (e) {
    return new Response(JSON.stringify({ error:e.message }), { status:500, headers:{'Content-Type':'application/json'} });
  }
}
export function onRequestOptions(){return new Response(null,{headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});}
