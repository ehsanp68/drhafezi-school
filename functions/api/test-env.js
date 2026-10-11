export async function onRequestGet(context) {
  const { env } = context;
  return new Response(JSON.stringify({
    has_panel_password: !!env.PANEL_PASSWORD,
    has_gh_token: !!env.GH_TOKEN,
    panel_password_length: env.PANEL_PASSWORD ? env.PANEL_PASSWORD.length : 0,
    gh_token_prefix: env.GH_TOKEN ? env.GH_TOKEN.substring(0, 10) + '...' : 'not set'
  }), {
    headers: { 'Content-Type': 'application/json' }
  });
}
