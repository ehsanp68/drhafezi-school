const REPO = 'ehsanp68/drhafezi-school';
const BRANCH = 'main';
const CONFIG_PATH = 'data/panel-config.json';

export async function onRequestGet(context) {
  const { env } = context;
  
  try {
    const headers = {
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${env.GH_TOKEN}`
    };
    
    // خواندن config
    const resp = await fetch(`https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}?ref=${BRANCH}`, { headers });
    const data = await resp.json();
    const content = decodeURIComponent(escape(atob(data.content)));
    const config = JSON.parse(content);
    
    // افزودن کاربر تست
    config.users.push({
      username: 'testuser',
      password: 'test123',
      name: 'کاربر تست',
      role: 'editor'
    });
    
    // ذخیره
    const newContent = btoa(unescape(encodeURIComponent(JSON.stringify(config, null, 2))));
    const saveResp = await fetch(`https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${env.GH_TOKEN}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github+json'
      },
      body: JSON.stringify({
        message: 'Test: add user',
        content: newContent,
        sha: data.sha,
        branch: BRANCH
      })
    });
    
    const saveResult = await saveResp.json();
    
    return new Response(JSON.stringify({
      success: saveResp.ok,
      message: saveResp.ok ? 'User added!' : 'Failed',
      result: saveResult
    }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}
