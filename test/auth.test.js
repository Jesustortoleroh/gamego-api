import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { describe, test } from "node:test";
import { createApp } from "../app.js";
import { createGithubOAuth } from "../auth/github.js";

function collection() {
  const documents = new Map();
  const findOne = async ({ _id, kind, state, expiresAt }) => {
    const doc = documents.get(_id);
    if (
      !doc ||
      (kind && doc.kind !== kind) ||
      (state && doc.state !== state) ||
      (expiresAt && doc.expiresAt <= expiresAt.$gt)
    )
      return null;
    return doc;
  };
  return {
    documents,
    findOne,
    insertOne: async (doc) => documents.set(doc._id, doc),
    updateOne: async ({ _id }, { $set }) =>
      documents.set(_id, { _id, ...$set }),
    findOneAndDelete: async (filter) => {
      const doc = await findOne(filter);
      return doc && documents.delete(doc._id) ? doc : null;
    },
    deleteOne: async ({ _id }) => documents.delete(_id),
  };
}

const profile = {
  id: 123,
  login: "gamego-user",
  name: "GameGo User",
  avatar_url: "https://example.test/avatar",
};
const user = {
  id: "123",
  username: "gamego-user",
  displayName: "GameGo User",
  email: "user@example.test",
  avatarUrl: "https://example.test/avatar",
};
const callbackUrl = "https://gamego.example.test/github/callback";

function fixture({ failExchange = false } = {}) {
  const requests = [];
  const provider = createGithubOAuth(
    {
      GITHUB_CLIENT_ID: "test-client",
      GITHUB_CLIENT_SECRET: "test-secret",
      RENDER_EXTERNAL_URL: "https://gamego.example.test/",
    },
    async (url, options) => {
      requests.push({ url, options });
      switch (url) {
        case "https://github.com/login/oauth/access_token":
          return Response.json(
            failExchange
              ? { error: "bad_verification_code" }
              : { access_token: "test-token" },
          );
        case "https://api.github.com/user":
          return Response.json(profile);
        case "https://api.github.com/user/emails":
          return Response.json([
            {
              primary: true,
              verified: false,
              email: "unverified@example.test",
            },
            { primary: true, verified: true, email: user.email },
          ]);
        default:
          throw new Error("Unexpected request URL");
      }
    },
  );
  return {
    provider,
    secret: "test-session-secret-at-least-32-bytes",
    users: collection(),
    sessions: collection(),
    requests,
  };
}

async function startApp(t, auth) {
  const server = createApp(
    undefined,
    undefined,
    undefined,
    undefined,
    auth,
  ).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));

  return (path, options) =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      redirect: "manual",
      ...options,
    });
}

function cookie(response, name) {
  return response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${name}=`));
}

async function startLogin(request) {
  const response = await request("/github");
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const pending = cookie(response, "gamego_oauth_login");
  assert.match(pending, /Path=\/github;.*HttpOnly; Secure; SameSite=Lax/);
  return {
    url: new URL(response.headers.get("location")),
    loginCookie: pending.split(";")[0],
  };
}

function finishLogin(request, { url, loginCookie }, extraCookies = "") {
  return request(
    `/github/callback?code=github-code&state=${url.searchParams.get("state")}`,
    {
      headers: { cookie: loginCookie + extraCookies },
    },
  );
}

describe("GitHub OAuth", () => {
  test("reports missing configuration and requires a session for me and logout", async (t) => {
    const request = await startApp(t);
    assert.equal((await request("/github")).status, 503);
    assert.equal((await request("/github/callback")).status, 503);
    assert.equal((await request("/auth/me")).status, 401);
    assert.equal(
      (await request("/auth/logout", { method: "POST" })).status,
      401,
    );
  });

  test("signs in with PKCE, returns to Swagger, identifies the user, and signs out", async (t) => {
    const auth = fixture();
    const request = await startApp(t, auth);
    const attempt = await startLogin(request);
    const { url } = attempt;
    assert.equal(
      url.origin + url.pathname,
      "https://github.com/login/oauth/authorize",
    );
    assert.equal(url.searchParams.get("client_id"), "test-client");
    assert.equal(url.searchParams.get("redirect_uri"), callbackUrl);
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");

    const result = await finishLogin(request, attempt);
    assert.equal(result.status, 302);
    assert.equal(result.headers.get("location"), "/api-docs/");
    assert.match(cookie(result, "gamego_oauth_login"), /^gamego_oauth_login=;/);
    const session = cookie(result, "gamego_session");
    assert.match(session, /Path=\/;.*HttpOnly; Secure; SameSite=Lax/);
    const sessionCookie = session.split(";")[0];
    const headers = { cookie: sessionCookie };

    const exchange = JSON.parse(auth.requests[0].options.body);
    assert.equal(exchange.code, "github-code");
    assert.equal(exchange.redirect_uri, callbackUrl);
    assert.equal(exchange.client_secret, "test-secret");
    assert.equal(
      createHash("sha256").update(exchange.code_verifier).digest("base64url"),
      url.searchParams.get("code_challenge"),
    );
    assert.equal(
      auth.requests[1].options.headers.authorization,
      "Bearer test-token",
    );
    assert.deepEqual(await auth.users.findOne({ _id: user.id }), {
      _id: user.id,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      avatarUrl: user.avatarUrl,
    });

    const me = await request("/auth/me", { headers });
    assert.equal(me.status, 200);
    const current = await me.json();
    assert.deepEqual(current.user, user);
    assert.match(current.csrfToken, /^[A-Za-z0-9_-]{43}$/);
    assert.equal((await finishLogin(request, attempt)).status, 400);
    assert.equal(
      (
        await request("/auth/me", {
          headers: { cookie: sessionCookie + "tampered" },
        })
      ).status,
      401,
    );

    assert.equal(
      (await request("/auth/logout", { method: "POST", headers })).status,
      403,
    );
    const loggedOut = await request("/auth/logout", {
      method: "POST",
      headers: { ...headers, "X-CSRF-Token": current.csrfToken },
    });
    assert.equal(loggedOut.status, 204);
    assert.match(cookie(loggedOut, "gamego_session"), /^gamego_session=;/);
    assert.equal((await request("/auth/me", { headers })).status, 401);
  });

  test("requires state, consumes denial callbacks, and rejects expired login attempts", async (t) => {
    const auth = fixture();
    const request = await startApp(t, auth);
    const attempt = await startLogin(request);
    const state = attempt.url.searchParams.get("state");
    const headers = { cookie: attempt.loginCookie };

    assert.equal(
      (await request("/github/callback?code=x&state=wrong", { headers }))
        .status,
      400,
    );
    assert.equal(
      (await request(`/github/callback?code=x&state=${state}`)).status,
      400,
    );
    const denied = await request(
      `/github/callback?error=access_denied&state=${state}`,
      { headers },
    );
    assert.equal(denied.status, 401);
    assert.equal((await finishLogin(request, attempt)).status, 400);

    const expired = await startLogin(request);
    for (const doc of auth.sessions.documents.values())
      doc.expiresAt = new Date(0);
    assert.equal((await finishLogin(request, expired)).status, 400);
    assert.equal(auth.requests.length, 0);
  });

  test("consumes state even when GitHub refuses the token exchange", async (t) => {
    const auth = fixture({ failExchange: true });
    const request = await startApp(t, auth);
    const attempt = await startLogin(request);
    const response = await finishLogin(request, attempt);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), {
      error: "GitHub sign-in could not be completed",
    });
    assert.equal(cookie(response, "gamego_session"), undefined);
    assert.equal((await finishLogin(request, attempt)).status, 400);
    assert.equal(auth.requests.length, 1);
  });

  test("rotates sign-in sessions and rejects expired sessions", async (t) => {
    const auth = fixture();
    const request = await startApp(t, auth);
    const first = await finishLogin(request, await startLogin(request));
    const firstCookie = cookie(first, "gamego_session").split(";")[0];
    const second = await finishLogin(
      request,
      await startLogin(request),
      `; ${firstCookie}`,
    );
    const secondCookie = cookie(second, "gamego_session").split(";")[0];

    assert.notEqual(firstCookie, secondCookie);
    assert.equal(auth.users.documents.size, 1);
    assert.equal(
      (await request("/auth/me", { headers: { cookie: firstCookie } })).status,
      401,
    );
    assert.equal(
      (await request("/auth/me", { headers: { cookie: secondCookie } })).status,
      200,
    );
    for (const doc of auth.sessions.documents.values())
      doc.expiresAt = new Date(0);
    assert.equal(
      (await request("/auth/me", { headers: { cookie: secondCookie } })).status,
      401,
    );
  });
});
