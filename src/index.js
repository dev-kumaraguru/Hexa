
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({
        status: "Backend running",
        supabaseConfigured: Boolean(
          env.SUPABASE_URL &&
          env.SUPABASE_ANON_KEY
        )
      });
    }

    return env.ASSETS.fetch(request);
  }
};
