import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const loginCookie = "gamego_oauth_login";
export const sessionCookie = "gamego_session";
export const loginLifetime = 10 * 60 * 1000;
export const sessionLifetime = 7 * 24 * 60 * 60 * 1000;

export function randomToken() {
  return randomBytes(32).toString("base64url");
}

export function matchesToken(expected, supplied) {
  const format = /^[A-Za-z0-9_-]{43}$/;
  return (
    typeof expected === "string" &&
    typeof supplied === "string" &&
    format.test(expected) &&
    format.test(supplied) &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))
  );
}

function sign(auth, cookie, id) {
  return createHmac("sha256", auth.secret)
    .update(`${cookie}.${id}`)
    .digest("base64url");
}

function cookieOptions(auth, cookie) {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: auth.provider.secureCookies,
    path: cookie === loginCookie ? "/github" : "/",
  };
}

export function readSessionId(req, auth, cookie) {
  const value = req.headers.cookie
    ?.split(/;\s*/)
    .find((entry) => entry.startsWith(`${cookie}=`));
  const match = value
    ?.slice(cookie.length + 1)
    .match(/^([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/);
  if (!match || !matchesToken(sign(auth, cookie, match[1]), match[2]))
    return null;
  return match[1];
}

export async function issueSession(res, auth, cookie, data, lifetime) {
  const id = randomToken();
  await auth.sessions.insertOne({
    _id: id,
    ...data,
    expiresAt: new Date(Date.now() + lifetime),
  });
  res.cookie(cookie, `${id}.${sign(auth, cookie, id)}`, {
    ...cookieOptions(auth, cookie),
    maxAge: lifetime,
  });
}

export function clearSessionCookie(res, auth, cookie) {
  res.clearCookie(cookie, cookieOptions(auth, cookie));
}

export async function readUserSession(req, auth) {
  if (!auth) return null;
  const id = readSessionId(req, auth, sessionCookie);
  if (!id) return null;
  return auth.sessions.findOne({
    _id: id,
    kind: "user",
    expiresAt: { $gt: new Date() },
  });
}
