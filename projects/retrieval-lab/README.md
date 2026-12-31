# Retrieval Lab

[Open hosted demo](https://labs.mergewhy.com/#agent/retrieval-lab) · [Run locally](../../README.md#run-locally)

Load the sample. Compare the rank of the correct document for an error code and a paraphrase. Change the fusion weight and run again. Local embeddings are fixtures.

[Workspace](retrieval.jsx) · [Implementation](../../shared/retrieval.mjs) · [Tests](../../tests/retrieval.test.mjs)

From the root after npm ci, run `node --test tests/retrieval.test.mjs`.
