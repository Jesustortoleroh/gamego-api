import { URL } from "node:url";

const githubHeaders = {
  accept: "application/vnd.github+json",
  "user-agent": "gamego-api",
};

export function createGithubOAuth(env = process.env, fetchGithub = fetch) {
  const clientId = env.GITHUB_CLIENT_ID;
  const clientSecret = env.GITHUB_CLIENT_SECRET;
  const baseUrl =
    env.RENDER_EXTERNAL_URL || `http://127.0.0.1:${env.PORT || 3000}`;
  let callback;
  try {
    callback = new URL(
      env.GITHUB_CALLBACK_URL ||
        `${baseUrl.replace(/\/+$/, "")}/github/callback`,
    );
  } catch {
    return null;
  }

  const loopback =
    callback?.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(callback.hostname);
  if (
    !clientId ||
    !clientSecret ||
    !callback ||
    (callback.protocol !== "https:" && !loopback) ||
    callback.pathname !== "/github/callback" ||
    callback.username ||
    callback.password ||
    callback.search ||
    callback.hash
  ) {
    return null;
  }

  const redirectUri = callback.href;
  async function request(url, options) {
    const response = await fetchGithub(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("GitHub OAuth request failed");
    return response.json();
  }

  return {
    secureCookies: callback.protocol === "https:",
    authorizationUrl(state, challenge) {
      const url = new URL("https://github.com/login/oauth/authorize");
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: "read:user user:email",
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
      }).toString();
      return url.href;
    },
    async getProfile(code, verifier) {
      const token = await request(
        "https://github.com/login/oauth/access_token",
        {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            redirect_uri: redirectUri,
            code_verifier: verifier,
          }),
        },
      );
      if (typeof token?.access_token !== "string" || !token.access_token) {
        throw new Error("GitHub did not return an access token");
      }
      const headers = {
        ...githubHeaders,
        authorization: `Bearer ${token.access_token}`,
      };
      const profile = await request("https://api.github.com/user", { headers });
      if (
        !Number.isSafeInteger(profile?.id) ||
        typeof profile.login !== "string" ||
        !profile.login
      ) {
        throw new Error("GitHub did not return a user profile");
      }
      const emails = await request("https://api.github.com/user/emails", {
        headers,
      });
      const email = emails.find(
        (entry) => entry.primary && entry.verified,
      )?.email;
      return {
        id: String(profile.id),
        username: profile.login,
        displayName: profile.name || profile.login,
        email: email || null,
        avatarUrl: profile.avatar_url || null,
      };
    },
  };
}

export async function setupGithubAuth(db, env = process.env) {
  const provider = createGithubOAuth(env);
  const secret = env.SESSION_SECRET;
  if (!provider || !secret || Buffer.byteLength(secret) < 32) return undefined;

  const sessions = db.collection("oauth_sessions");
  await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  return { provider, secret, sessions, users: db.collection("oauth_users") };
}
