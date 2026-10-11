export async function onRequestPost(context) {
  const { request, env } = context;
  
  try {
    const body = await request.json();
    const password = body.password;
    
    // فقط چک کردن رمز عبور
    if (password === env.PANEL_PASSWORD) {
      return new Response(JSON.stringify({ 
        success: true,
        user: { username: 'admin', name: 'مدیر سیستم', role: 'admin' }
      }), {
        headers: { 
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }
    
    return new Response(JSON.stringify({ success: false, error: 'رمز اشتباه است' }), {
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
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
