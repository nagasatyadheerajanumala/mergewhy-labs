import http from "node:http";
import { createServer } from "vite";
import { createAPI, stepRun } from "../server/core.mjs";
import { MemoryStore } from "../server/memory.mjs";
const store = new MemoryStore();
const fixtureProvider = {
  async embed(input) {
    // Deliberately synthetic local vectors, never imported into production.
    const vectors = input.map((text, i) => {
      const v = Array(256).fill(0);
      const match = text
        .match(
          /E104|password|secret|invoices|spreadsheet|429|teammate|payment/i,
        )?.[0]
        ?.toLowerCase();
      const idx =
        {
          e104: 0,
          password: 1,
          secret: 1,
          invoices: 2,
          spreadsheet: 2,
          429: 3,
          teammate: 4,
          payment: 5,
        }[match] ?? i;
      v[idx] = 1;
      return v;
    });
    return { vectors, cost: 20, usage: { total_tokens: 1000 } };
  },
  async complete(stage, _, data) {
    const result =
      stage === "action_plan"
        ? {
            summary:
              "Close the shipped sign-in fix; leave unfinished tasks unchanged.",
            actions: [
              {
                taskId: "TASK-102",
                status: "done",
                reason: "The fix shipped and QA confirmed it works.",
              },
            ],
          }
        : stage === "plan"
          ? {
              subquestions: ["When is exact matching useful?"],
              query: "hybrid search tradeoffs",
            }
          : stage === "search"
            ? {
                queries: [data.query],
                sources: [
                  {
                    url:
                      (data.already_read.length
                        ? "https://second.example.org/"
                        : "https://example.com/") +
                      "fixture-" +
                      data.query.length,
                    title: "Local fixture: retrieval guide",
                  },
                ],
              }
            : stage === "draft"
              ? {
                  claims: [
                    {
                      claim:
                        "Hybrid retrieval combines lexical and semantic signals.",
                      passage_ids: [data.sources[0].passages[0].id],
                    },
                  ],
                  gaps: ["This is a fixture, not a live search result."],
                }
              : stage === "verify"
                ? {
                    verdicts: [
                      ...(data.challenge_source_ids ?? [])
                        .slice(0, 1)
                        .map((id) => ({
                          claim_id: "H1",
                          verdict: "supported",
                          reason: "The second fixture describes both signals.",
                          evidence: [
                            {
                              passage_id: id + ":P1",
                              quote:
                                "Hybrid retrieval combines lexical and semantic signals.",
                            },
                          ],
                        })),
                      {
                        claim_id: "C1",
                        verdict: "supported",
                        reason:
                          "The fixture explicitly describes both signals.",
                        evidence: [
                          {
                            passage_id: data.sources[0].passages[0].id,
                            quote:
                              "Hybrid retrieval combines lexical and semantic signals.",
                          },
                        ],
                      },
                    ],
                  }
                : {
                    query: "hybrid search limitations exact identifiers",
                    gaps: [
                      "Check performance against your own labeled questions.",
                    ],
                  };
    return {
      data: result,
      usage: {
        input_tokens: 100,
        output_tokens: 100,
        search_calls: stage === "search" ? 1 : 0,
      },
      cost: 525,
    };
  },
};
const sourceReader = async (source, id) => ({
  ...source,
  id,
  published: null,
  passages: [
    {
      id: id + ":P1",
      text: "Hybrid retrieval combines lexical and semantic signals. Evaluate the results on your own questions before changing a production search system.",
    },
  ],
});
const api = createAPI({
  store,
  authenticate: async () => "local-fixture-user",
  start: async ({ ownerId, id }) => {
    setTimeout(async () => {
      for (let n = 0; n < 30; n++) {
        const result = await stepRun({
          store,
          provider: fixtureProvider,
          sourceReader,
          ownerId,
          id,
        });
        if (result.done) break;
        await new Promise((r) => setTimeout(r, 350));
      }
    }, 0);
  },
});
http
  .createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const r = await api(
        new Request("http://127.0.0.1:4175" + req.url, {
          method: req.method,
          headers: req.headers,
          body: ["GET", "HEAD"].includes(req.method)
            ? undefined
            : Buffer.concat(chunks),
        }),
      );
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(await r.text());
    } catch {
      res.writeHead(500);
      res.end("{}");
    }
  })
  .listen(4175, "127.0.0.1");
const vite = await createServer();
await vite.listen();
vite.printUrls();
console.log(
  "LOCAL FIXTURES ONLY. No paid model calls; no production authentication.",
);
