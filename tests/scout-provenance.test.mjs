import test from "node:test";
import assert from "node:assert/strict";
import { OpenAIProvider } from "../packages/scout/provider.mjs";
function provider({
  sources = [],
  annotations = [],
  text = "{}",
  events = [],
} = {}) {
  return new OpenAIProvider("test-only", async () =>
    Response.json({
      status: "completed",
      usage: { input_tokens: 100, output_tokens: 100 },
      output: [
        {
          type: "web_search_call",
          status: "completed",
          action: { type: "search", sources },
        },
        ...events,
        {
          type: "message",
          content: [{ type: "output_text", text, annotations }],
        },
      ],
    }),
  );
}
test("tracking variants match provenance but fetch the recorded URL", async () => {
  const p = provider({
    sources: [
      { url: "https://docs.example.com/hybrid?utm_source=search#section" },
    ],
    text: JSON.stringify({
      selected_urls: ["https://docs.example.com/hybrid"],
    }),
  });
  const { data } = await p.complete("search", "search", {});
  assert.equal(
    data.sources[0].url,
    "https://docs.example.com/hybrid?utm_source=search",
  );
  assert.equal(data.selection.matched, 1);
});
test("native citation annotations work when action.sources is absent", async () => {
  const p = provider({
    annotations: [
      {
        type: "url_citation",
        url: "https://docs.example.com/hybrid",
        title: "Hybrid search",
      },
    ],
    text: "The web search returned a useful reference.",
  });
  const { data } = await p.complete("search", "search", {});
  assert.equal(data.sources[0].title, "Hybrid search");
  assert.equal(data.selection.citation_records, 1);
});
test("invented links, private citations and unfinished sources never enter the queue", async () => {
  const p = provider({
    annotations: [{ type: "url_citation", url: "https://127.0.0.1/private" }],
    events: [
      {
        type: "web_search_call",
        status: "incomplete",
        action: {
          type: "search",
          sources: [{ url: "https://example.com/unfinished" }],
        },
      },
    ],
    text: JSON.stringify({ selected_urls: ["https://example.com/invented"] }),
  });
  await assert.rejects(
    p.complete("search", "search", {}),
    (e) => e.code === "no_sources" && e.diagnostics.source_records === 0,
  );
});
test("fallback is bounded, deduplicated and excludes previously read sources", async () => {
  const sources = [
    "old",
    "one",
    "one?utm_source=x",
    "two",
    "three",
    "four",
  ].map((x) => ({ url: "https://example.com/" + x }));
  const { data } = await provider({ sources, text: "null" }).complete(
    "search",
    "search",
    { already_read: ["https://example.com/old"] },
  );
  assert.deepEqual(
    data.sources.map((x) => x.url),
    [
      "https://example.com/one",
      "https://example.com/two",
      "https://example.com/three",
    ],
  );
});
test("all-seen sources are a recorded empty round, not a fabricated replacement", async () => {
  const { data } = await provider({
    sources: [{ url: "https://example.com/old" }],
  }).complete("search", "search", {
    already_read: ["https://example.com/old"],
  });
  assert.deepEqual(data.sources, []);
  assert.equal(data.selection.source_records, 1);
});
test("meaningful query parameters remain distinct", async () => {
  const { data } = await provider({
    sources: [
      { url: "https://example.com/doc?v=1" },
      { url: "https://example.com/doc?v=2" },
    ],
    text: JSON.stringify({ selected_urls: ["https://example.com/doc?v=2"] }),
  }).complete("search", "search", {});
  assert.equal(data.sources[0].url, "https://example.com/doc?v=2");
  assert.equal(data.sources.length, 2);
});

test("tracking links do not reread an existing document or consume another slot", async () => {
  const { data } = await provider({
    sources: [
      {
        url: "https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html?trk=article",
      },
      { url: "https://example.com/new?gclid=123" },
      { url: "https://example.com/new?fbclid=456" },
      { url: "https://example.com/new?v=2" },
    ],
  }).complete("search", "", {
    already_read: [
      "https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html",
    ],
  });
  assert.deepEqual(
    data.sources.map((s) => s.url),
    ["https://example.com/new?gclid=123", "https://example.com/new?v=2"],
  );
});
test("unsupported selected formats are replaced only by provider-recorded readable candidates", async () => {
  const { data } = await provider({
    sources: [
      { url: "https://example.com/guide.PDF?download=1" },
      { url: "https://example.com/a" },
      { url: "https://example.com/b" },
      { url: "https://example.com/c" },
    ],
    text: JSON.stringify({
      selected_urls: [
        "https://example.com/guide.PDF?download=1",
        "https://example.com/invented",
      ],
    }),
  }).complete("search", "", {});
  assert.deepEqual(
    data.sources.map((s) => s.url),
    ["https://example.com/a", "https://example.com/b", "https://example.com/c"],
  );
  assert.equal(data.selection.unsupported, 1);
  assert.equal(data.selection.fallback, 3);
});
test("an all-PDF result remains an empty recorded round rather than invented HTML URLs", async () => {
  const { data } = await provider({
    sources: [{ url: "https://example.com/file.pdf" }],
  }).complete("search", "", {});
  assert.deepEqual(data.sources, []);
  assert.equal(data.selection.unsupported, 1);
});
