export async function onRequestPost(context) {
  const { request, env } = context;
  
  console.log('=== AUTH FUNCTION CALLED ===');
  console.log('Request method:', request.method);
  console.log('Request URL:', request.url);
  
  try {
    const body = await request.json();
    console.log('Request body:', JSON.stringify(body));
    
    const password = body.password;
    console.log('Password received:', password ? 'YES (length: ' + password.length + ')' : 'NO');
    console.log('PANEL_PASSWORD env:', env.PANEL_PASSWORD ? 'SET (length: ' + env.PANEL_PASSWORD.length + ')' : 'NOT SET');
    
    if (!password) {
      console.log('ERROR: No password provided');
      return new Response(JSON.stringify({ success: false, error: 'رمز عبور الزامی است' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    console.log('Comparing passwords...');
    console.log('Provided:', password);
    console.log('Expected:', env.PANEL_PASSWORD);
    console.log('Match:', password === env.PANEL_PASSWORD);
    
    if (password === env.PANEL_PASSWORD) {
      console.log('SUCCESS: Password matched!');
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
    
    console.log('FAILURE: Password did not match');
    return new Response(JSON.stringify({ success: false, error: 'رمز اشتباه است' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (e) {
    console.log('EXCEPTION:', e.message);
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
