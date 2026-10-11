export async function onRequestPost(context) {
  const { request } = context;
  try {
    const body = await request.json();
    const username = (body.username || 'admin').trim();
    const password = body.password;

    // بررسی دقیق نام کاربری و رمز عبور ثابت
    if (username === 'admin' && password === 'hafezi1405@#@') {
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
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
