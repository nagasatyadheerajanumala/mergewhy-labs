import test from "node:test";
import assert from "node:assert/strict";
import { isPublicAddress, publicLookup } from "../server/public-fetch.mjs";

test("source sockets reject private, metadata, mapped and special addresses", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "169.254.169.254",
    "169.254.170.2",
    "172.16.1.1",
    "192.168.1.1",
    "100.64.1.2",
    "224.0.0.1",
    "198.18.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fe80::1",
    "2002:7f00:1::",
    "2001:db8::1",
  ])
    assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["8.8.8.8", "104.18.1.2", "2606:4700:4700::1111"])
    assert.equal(isPublicAddress(ip), true, ip);
});

test("DNS validation pins checked answers and rejects a mixed private answer", async () => {
  const records = [{ address: "104.18.1.2", family: 4 }];
  const resolve = (host, opts, cb) => {
    assert.equal(opts.all, true);
    cb(null, records);
  };
  const result = await new Promise((resolveResult, reject) =>
    publicLookup(resolve)("docs.vendor.com", { all: true }, (e, a) =>
      e ? reject(e) : resolveResult(a),
    ),
  );
  assert.equal(result, records);
  await assert.rejects(
    new Promise((resolveResult, reject) =>
      publicLookup((host, opts, cb) =>
        cb(null, [...records, { address: "10.0.0.1", family: 4 }]),
      )("docs.vendor.com", { all: true }, (e, a) =>
        e ? reject(e) : resolveResult(a),
      ),
    ),
    /non-public/,
  );
});
