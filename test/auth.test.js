import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, test } from "node:test";
import { createApp } from "../app.js";

// Helper to start the server (same pattern as your other tests)
async function startApp(t) {
  // createApp(warehouses, items, employees, customers) — all undefined for auth tests
  const server = createApp(undefined, undefined, undefined, undefined).listen(
    0,
    "127.0.0.1",
  );
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));

  return (path, options) =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
}

describe("Auth API (Not Implemented)", () => {
  // authRoutes is mounted at '/' in app.js, so there is no prefix.
  // Final routes come straight from routes/auth.js.
  const prefix = "";

  test("all auth routes return 501 Not Implemented", async (t) => {
    const request = await startApp(t);

    // Routes exactly as defined in routes/auth.js
    const cases = [
      { method: "GET", url: `${prefix}/github` },
      { method: "GET", url: `${prefix}/github/callback` },
      { method: "GET", url: `${prefix}/auth/me` },
      { method: "POST", url: `${prefix}/auth/logout` },
    ];

    for (const { method, url } of cases) {
      const response = await request(url, { method });

      assert.equal(
        response.status,
        501,
        `Failed on ${method} ${url} (got ${response.status})`,
      );

      const body = await response.json();
      assert.deepEqual(
        body,
        {
          message: `${method} ${url} is planned but not built yet.`,
        },
        `Wrong message on ${method} ${url}`,
      );
    }
  });
});
