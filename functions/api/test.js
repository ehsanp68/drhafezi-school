// تابع تست ساده - با GET کار می‌کند
export async function onRequestGet(context) {
  return new Response(JSON.stringify({ 
    success: true, 
    message: 'توابع Cloudflare فعال هستند! ✅',
    timestamp: new Date().toISOString(),
    env_check: {
      has_gh_token: !!context.env.GH_TOKEN,
      has_panel_password: !!context.env.PANEL_PASSWORD
    }
  }), {
    headers: { 
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
