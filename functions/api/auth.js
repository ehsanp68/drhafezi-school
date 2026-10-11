// تابع تأیید رمز عبور ورود به پنل
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const { password } = await request.json();
    
    if (password === env.PANEL_PASSWORD) {
      // ساخت توکن ساده برای احراز هویت
      const token = btoa(password + ':' + Date.now());
      return new Response(JSON.stringify({ success: true, token }), {
        headers: { 
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }
    
    return new Response(JSON.stringify({ success: false, error: 'رمز عبور اشتباه است' }), {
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

// برای CORS (درخواست‌های OPTIONS از مرورگر)
export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
