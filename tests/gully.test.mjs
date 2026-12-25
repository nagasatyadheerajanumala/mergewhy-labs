import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("Gully catalog entry links to a self-contained replay with source and attribution", () => {
  const html = readFileSync("public/gully.html", "utf8");
  assert.match(readFileSync("src/main.jsx", "utf8"), /href="\/gully.html"/);
  for (const path of ["gully/lab-0.4.0.js", "gully/48.png"]) {
    assert.ok(html.includes("/" + path));
    assert.ok(readFileSync("public/" + path).length);
  }
  for (const value of [
    "CC BY 4.0",
    "Cricsheet",
    "/releases/tag/v0.4.0",
    "CHASE.md",
    "MergeWhy Labs",
    "/gully/LICENSE.txt",
  ])
    assert.ok(html.includes(value));
});
