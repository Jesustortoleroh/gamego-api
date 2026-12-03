import { createHash } from "node:crypto";
import {
  clearSessionCookie,
  issueSession,
  loginCookie,
  loginLifetime,
  matchesToken,
  randomToken,
  readSessionId,
  readUserSession,
  sessionCookie,
  sessionLifetime,
} from "../auth/sessions.js";

function unavailable(res) {
  return res
    .status(503)
    .json({ error: "GitHub OAuth is not configured on this server" });
}

function signInRequired(res) {
  return res.status(401).json({ error: "Sign in with GitHub first" });
}

export const login = async (req, res) => {
  // #swagger.summary = 'Sign in with GitHub'
  // #swagger.description = 'Open /github directly in the browser. After signing in, GitHub returns to the callback and the API redirects to Swagger.'
  // #swagger.responses[302] = { description: 'Redirect to GitHub' }
  // #swagger.responses[503] = { description: 'GitHub OAuth is not configured' }
  // #swagger.responses[500] = { description: 'Sign-in could not be started' }
  const auth = req.app.locals.githubAuth;
  if (!auth) return unavailable(res);

  const state = randomToken();
  const verifier = randomToken();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorizationUrl = auth.provider.authorizationUrl(state, challenge);
  await issueSession(
    res,
    auth,
    loginCookie,
    { kind: "login", state, verifier },
    loginLifetime,
  );
  res.redirect(302, authorizationUrl);
};

export const callback = async (req, res) => {
  // #swagger.summary = 'GitHub login callback'
  // #swagger.description = 'GitHub invokes this route after authorization. On success the server creates a session and redirects to /api-docs/.'
  // #swagger.parameters['code'] = { in: 'query', type: 'string', description: 'GitHub authorization code on success' }
  // #swagger.parameters['state'] = { in: 'query', type: 'string', required: true, description: 'State from the sign-in request' }
  // #swagger.parameters['error'] = { in: 'query', type: 'string', description: 'GitHub error on cancellation or denial' }
  // #swagger.responses[302] = { description: 'Signed in and redirected to Swagger' }
  // #swagger.responses[400] = { description: 'Invalid or expired OAuth state or missing code' }
  // #swagger.responses[401] = { description: 'GitHub sign-in was cancelled or rejected' }
  // #swagger.responses[502] = { description: 'GitHub token exchange or profile request failed' }
  // #swagger.responses[503] = { description: 'GitHub OAuth is not configured' }
  // #swagger.responses[500] = { description: 'Session could not be created' }
  const auth = req.app.locals.githubAuth;
  if (!auth) return unavailable(res);

  const { code, state, error } = req.query;
  const id = readSessionId(req, auth, loginCookie);
  const pending =
    id && typeof state === "string"
      ? await auth.sessions.findOneAndDelete({
          _id: id,
          kind: "login",
          state,
          expiresAt: { $gt: new Date() },
        })
      : null;
  if (!pending)
    return res
      .status(400)
      .json({ error: "Invalid or expired OAuth state; restart sign-in" });

  clearSessionCookie(res, auth, loginCookie);
  if (error)
    return res
      .status(401)
      .json({ error: "GitHub sign-in was cancelled or rejected" });
  if (typeof code !== "string" || !code) {
    return res
      .status(400)
      .json({ error: "Missing GitHub authorization code; restart sign-in" });
  }

  let profile;
  try {
    profile = await auth.provider.getProfile(code, pending.verifier);
  } catch {
    return res
      .status(502)
      .json({ error: "GitHub sign-in could not be completed" });
  }

  const { id: userId, ...publicProfile } = profile;
  await auth.users.updateOne(
    { _id: userId },
    { $set: publicProfile },
    { upsert: true },
  );

  const oldId = readSessionId(req, auth, sessionCookie);
  if (oldId) await auth.sessions.deleteOne({ _id: oldId, kind: "user" });
  await issueSession(
    res,
    auth,
    sessionCookie,
    {
      kind: "user",
      userId,
      csrfToken: randomToken(),
    },
    sessionLifetime,
  );
  res.redirect(302, "/api-docs/");
};

export const me = async (req, res) => {
  // #swagger.summary = 'Get the signed-in GitHub user'
  // #swagger.description = 'Sign in through /github in this browser. Copy csrfToken into Swagger Authorize before calling POST /auth/logout.'
  // #swagger.responses[200] = { description: 'Public GitHub profile and CSRF token', schema: { $ref: '#/definitions/AuthSession' } }
  // #swagger.responses[401] = { description: 'A signed-in session is required' }
  // #swagger.responses[500] = { description: 'Session could not be read' }
  const auth = req.app.locals.githubAuth;
  const session = await readUserSession(req, auth);
  if (!session) return signInRequired(res);
  const profile = await auth.users.findOne({ _id: session.userId });
  if (!profile) return signInRequired(res);

  const { _id: id, username, displayName, email, avatarUrl } = profile;
  res.json({
    user: { id, username, displayName, email, avatarUrl },
    csrfToken: session.csrfToken,
  });
};

export const logout = async (req, res) => {
  // #swagger.summary = 'Sign out'
  // #swagger.description = 'Requires the session cookie and X-CSRF-Token from GET /auth/me.'
  // #swagger.security = [{ "csrfToken": [] }]
  // #swagger.responses[204] = { description: 'Session deleted and cookie cleared' }
  // #swagger.responses[401] = { description: 'A signed-in session is required' }
  // #swagger.responses[403] = { description: 'Missing or invalid CSRF token' }
  // #swagger.responses[500] = { description: 'Session could not be deleted' }
  const auth = req.app.locals.githubAuth;
  const session = await readUserSession(req, auth);
  if (!session) return signInRequired(res);
  if (!matchesToken(session.csrfToken, req.get("X-CSRF-Token"))) {
    return res
      .status(403)
      .json({ error: "A valid X-CSRF-Token header is required" });
  }

  await auth.sessions.deleteOne({ _id: session._id, kind: "user" });
  clearSessionCookie(res, auth, sessionCookie);
  res.status(204).end();
};
