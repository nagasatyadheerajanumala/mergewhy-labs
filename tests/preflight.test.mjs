import test from "node:test";
import assert from "node:assert/strict";
import { handler } from "../server/api.mjs";

test("browser preflight succeeds without a session or runtime secrets", async () => {
  const response = await handler({
    requestContext: { http: { method: "OPTIONS" } },
    rawPath: "/api/runs",
    headers: {
      origin: "https://mergewhy.com",
      "access-control-request-method": "POST",
      "access-control-request-headers": "authorization,content-type",
    },
  });
  assert.equal(response.statusCode, 204);
  assert.equal(response.body, "");
});
