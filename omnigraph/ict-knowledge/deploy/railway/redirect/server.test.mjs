import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";

import { createRedirectServer } from "./server.mjs";

test("legacy redirect service exposes only liveness and an exact root redirect", async (t) => {
  const server = createRedirectServer({
    PUBLIC_APP_URL: "https://public.example.test/",
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const root = await fetch(`${baseUrl}/`, { redirect: "manual" });
  assert.equal(root.status, 308);
  assert.equal(root.headers.get("location"), "https://public.example.test/");
  assert.equal(root.headers.get("cache-control"), "no-store");
  assert.equal(await root.text(), "");

  const head = await fetch(`${baseUrl}/`, { method: "HEAD", redirect: "manual" });
  assert.equal(head.status, 308);
  assert.equal(await head.text(), "");

  assert.equal((await fetch(`${baseUrl}/livez`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/?probe=1`, { redirect: "manual" })).status, 404);
  assert.equal((await fetch(`${baseUrl}/visual-lab`, { redirect: "manual" })).status, 404);
  assert.equal((await fetch(`${baseUrl}/`, { method: "POST" })).status, 404);
});

test("legacy redirect service rejects unsafe destinations", () => {
  assert.throws(
    () => createRedirectServer({ PUBLIC_APP_URL: "http://public.example.test/" }),
    /HTTPS origin URL/,
  );
  assert.throws(
    () => createRedirectServer({ PUBLIC_APP_URL: "https://public.example.test/path" }),
    /HTTPS origin URL/,
  );
});
