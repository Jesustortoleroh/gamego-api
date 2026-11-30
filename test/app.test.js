import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../app.js";

test("GET / returns the API running message", async (t) => {
  const server = createApp(undefined, undefined, undefined, undefined).listen(
    0,
    "127.0.0.1",
  );
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    message: "GameGo API is running!",
  });
});
