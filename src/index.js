
const ACCESS_COOKIE = "__Host-hexa_at";
const REFRESH_COOKIE = "__Host-hexa_rt";

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

function getCookie(request, name) {
  const cookies = request.headers.get("Cookie") || "";

  for (const item of cookies.split(";")) {
    const index = item.indexOf("=");

    if (index < 0) continue;

    const key = item.slice(0, index).trim();

    if (key === name) {
      return decodeURIComponent(item.slice(index + 1).trim());
    }
  }

  return null;
}

function setCookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function clearCookie(name) {
  return `${name}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

function setSessionCookies(response, session) {
  response.headers.append(
    "Set-Cookie",
    setCookie(ACCESS_COOKIE, session.access_token, session.expires_in || 3600)
  );

  response.headers.append(
    "Set-Cookie",
    setCookie(REFRESH_COOKIE, session.refresh_token, 60 * 60 * 24 * 30)
  );

  return response;
}

function clearSessionCookies(response) {
  response.headers.append("Set-Cookie", clearCookie(ACCESS_COOKIE));
  response.headers.append("Set-Cookie", clearCookie(REFRESH_COOKIE));
  return response;
}

async function supabaseAuth(env, path, options = {}) {
  return fetch(`${env.SUPABASE_URL}/auth/v1/${path}`, {
    ...options,
    headers: {
      "apikey": env.SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
      ...options.headers
    }
  });
}

async function getUser(env, token) {
  const response = await supabaseAuth(env, "user", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (!response.ok) return null;

  return response.json();
}

async function login(request, env) {
  const { email, password } = await request.json();

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password ||
    password.length > 1024
  ) {
    return json({ error: "Invalid credentials" }, 400);
  }

  const response = await supabaseAuth(
    env,
    "token?grant_type=password",
    {
      method: "POST",
      body: JSON.stringify({
        email: email.trim(),
        password
      })
    }
  );

  if (!response.ok) {
    return json({ error: "Invalid email or password" }, 401);
  }

  const session = await response.json();

  if (
    !session.user ||
    session.user.id !== env.OWNER_USER_ID
  ) {
    return json({ error: "Access denied" }, 403);
  }

  const result = json({
    success: true,
    user: {
      id: session.user.id,
      email: session.user.email
    }
  });

  return setSessionCookies(result, session);
}

async function me(request, env) {
  const accessToken = getCookie(request, ACCESS_COOKIE);
  const refreshToken = getCookie(request, REFRESH_COOKIE);

  if (!accessToken && !refreshToken) {
    return json({ authenticated: false }, 401);
  }

  let user = accessToken
    ? await getUser(env, accessToken)
    : null;

  let newSession = null;

  // Refresh expired or invalid access token
  if (!user && refreshToken) {
    const response = await supabaseAuth(
      env,
      "token?grant_type=refresh_token",
      {
        method: "POST",
        body: JSON.stringify({
          refresh_token: refreshToken
        })
      }
    );

    if (response.ok) {
      newSession = await response.json();
      user = newSession.user;
    }
  }

  if (!user || user.id !== env.OWNER_USER_ID) {
    const result = json({ authenticated: false }, 401);
    return clearSessionCookies(result);
  }

  const result = json({
    authenticated: true,
    user: {
      id: user.id,
      email: user.email
    }
  });

  return newSession
    ? setSessionCookies(result, newSession)
    : result;
}

async function logout(request, env) {
  const accessToken = getCookie(request, ACCESS_COOKIE);

  if (accessToken) {
    // Revoke the Supabase session
    await supabaseAuth(env, "logout", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }).catch(() => {});
  }

  return clearSessionCookies(
    json({ success: true })
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      if (
        !env.SUPABASE_URL ||
        !env.SUPABASE_ANON_KEY ||
        !env.OWNER_USER_ID
      ) {
        return json({ error: "Server configuration missing" }, 500);
      }

      // Only allow requests from this application's origin
      if (
        ["POST"].includes(request.method) &&
        request.headers.get("Origin") !== url.origin
      ) {
        return json({ error: "Invalid request origin" }, 403);
      }

      try {
        if (
          url.pathname === "/api/login" &&
          request.method === "POST"
        ) {
          return await login(request, env);
        }

        if (
          url.pathname === "/api/me" &&
          request.method === "GET"
        ) {
          return await me(request, env);
        }

        if (
          url.pathname === "/api/logout" &&
          request.method === "POST"
        ) {
          return await logout(request, env);
        }

        return json({ error: "Not found" }, 404);
      } catch {
        return json({ error: "Internal server error" }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
