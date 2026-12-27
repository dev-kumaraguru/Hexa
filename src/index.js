export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({
        status: "Backend running",
        urlExists: !!env.SUPABASE_URL,
        keyExists: !!env.SUPABASE_ANON_KEY,
        urlLength: env.SUPABASE_URL?.length || 0,
        keyLength: env.SUPABASE_ANON_KEY?.length || 0
      });
    }

    return env.ASSETS.fetch(request);
  }
};
