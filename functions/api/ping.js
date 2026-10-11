export async function onRequestGet(context) {
  return new Response(JSON.stringify({ 
    message: 'Hello from Cloudflare Functions!',
    timestamp: new Date().toISOString()
  }), {
    headers: { 'Content-Type': 'application/json' }
  });
}
