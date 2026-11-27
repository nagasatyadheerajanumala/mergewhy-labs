# Retrieval Lab

A retrieval evaluation workbench, not an autonomous web researcher or answer generator. It uses the existing Clerk authentication, DynamoDB owned records, Lambda worker and Step Functions execution. Each submitted experiment is immutable and saved for seven days. Copying opens an editable new draft; it does not mutate the original or submit a paid request automatically.

## Inputs and algorithms

- 3–12 text documents, 120 UTF-8 bytes per title, 1,600 bytes per body and 12 KB total including titles. Each whole document is a retrieval unit; there is no chunking, PDF parser, remote URL fetch or vector database.
- 1–5 queries, up to 300 UTF-8 bytes each. Optional user labels identify one or more relevant document IDs. Unlabeled queries are excluded from aggregate relevance metrics. Empty-answer relevance judgments are not supported in this version.
- BM25 uses Unicode NFKC/lowercase letter-and-number tokens, unique query terms, k1=1.2 and b=0.75. It has no stemming or stopword removal. Only positive keyword matches enter the keyword ranking.
- Vector retrieval uses exact cosine similarity over the small corpus. One OpenAI `text-embedding-3-small` batch embeds all document title/body texts and query texts at 256 dimensions. Labels are never sent to the embedding provider or used to rank documents.
- Hybrid retrieval uses weighted reciprocal rank fusion over full keyword/vector rankings: `(1-w)/(60+keywordRank) + w/(60+vectorRank)`. Missing ranks contribute zero. Weight choices are 0, .25, .5, .75 and 1. Ties sort by document ID.
- Top K is 1–5, no larger than the corpus. Precision@K uses K as denominator even if fewer documents return. Recall@K uses all labeled relevant documents. MRR@K is reciprocal first relevant rank within K or zero. Aggregate metrics are macro averages over labeled queries only.

Embedding model/dimension support and standard price were checked against [OpenAI's embedding guide](https://developers.openai.com/api/docs/guides/embeddings) and [model page](https://developers.openai.com/api/docs/models/text-embedding-3-small) on November 27, 2026. Recorded estimated API cost uses $0.02 per million tokens, rounded upward to a whole microdollar. This excludes AWS infrastructure and is not a provider invoice.

## Reliability, history and costs

A worker conditionally acquires the run and reserves $0.005 from the existing shared $5/day allowance before the single embedding batch. Its 13.5 KB maximum batch is well below that reservation at the configured standard token rate. Paid failures are not retried automatically; ambiguous usage keeps its reservation. Indexes, vector count, dimensions, finite values and nonzero norms are checked. A failed embedding step produces an explicit failed experiment, never synthetic vector scores. The fixture provider lives only in the loopback development server.

Run creation deduplicates by authenticated owner and UUID; corpus, labels and settings participate in idempotency. The five-runs-per-user daily limit is shared with the other agents. An operator can set a `retrievalRunLimit` on a specific day's existing usage row for an explicitly authorized exception; it applies only to Retrieval Lab, is not accepted from client input, and does not reset counts or change the shared spending cap.

History listing omits corpus bodies. Detail, thread, export data and comparisons use the same owner-scoped reads. Results store the original corpus, labels, settings, algorithm version, dataset hash, full rankings, metrics, token usage, timing and trace. Embedding vectors are not retained. API expiry is enforced even before DynamoDB TTL removes rows.

Saved-run recall differences are shown only when dataset hash (including labels) and K match. Comparing changed models is not yet supported. Re-running calls the provider again; an unpinned embedding model can change, so exports preserve observed rankings rather than promising identical future embeddings.

## Interpretation limits

The starter corpus is synthetic and manually labeled for demonstration. It is not an independent benchmark. Relevance labels are user judgments. Vector search returns nearest documents even for out-of-domain questions; cosine scores are not confidence or truth probabilities. Different method score scales are not directly comparable.

Measured ranking time is small-corpus in-memory computation, excluding embedding/network/cold-start latency. The separately reported embedding batch time covers all documents and queries. Hybrid timing includes the two ranking computations plus fusion. These are observations from one execution, not production latency predictions. Each experiment sends documents and queries to OpenAI; do not include secrets.
