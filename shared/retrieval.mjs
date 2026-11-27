export const RETRIEVAL_VERSION = "retrieval-v1";
export const EMBEDDING_MODEL = "text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 256;
export const METHODS = ["keyword", "vector", "hybrid"];
export const SAMPLE_EXPERIMENT = {
  documents: [
    {
      id: "D1",
      title: "E104: expired API token",
      text: "Error E104 means your API token has expired. Generate a new token in Settings, replace the old token, and retry the request.",
    },
    {
      id: "D2",
      title: "Recover account access",
      text: "If you cannot remember your password, choose Forgot password on the sign-in screen. We email a recovery link to your verified address.",
    },
    {
      id: "D3",
      title: "Export invoices",
      text: "Workspace administrators can download invoices as CSV from Billing > Invoices. Choose a date range and select Export.",
    },
    {
      id: "D4",
      title: "API request limits",
      text: "HTTP 429 means too many requests. Wait for the Retry-After interval and use exponential backoff. Upgrading your plan increases request limits.",
    },
    {
      id: "D5",
      title: "Invite teammates",
      text: "Open Workspace > Members and select Invite. Enter a teammate email and choose Member or Admin. Invitations expire after seven days.",
    },
    {
      id: "D6",
      title: "Change payment card",
      text: "An administrator can replace the billing card in Billing > Payment method. The new card is used for future subscription payments.",
    },
  ],
  queries: [
    { id: "Q1", text: "How do I fix E104?", relevantIds: ["D1"] },
    {
      id: "Q2",
      text: "I forgot my login secret. How can I get back in?",
      relevantIds: ["D2"],
    },
    {
      id: "Q3",
      text: "Download a spreadsheet of our bills",
      relevantIds: ["D3"],
    },
  ],
  topK: 3,
  vectorWeight: 0.5,
};
const bytes = (s) => new TextEncoder().encode(s).length;
function clean(value, name, max) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    bytes(value) > max ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/.test(value)
  )
    throw new Error(`${name} must be readable text up to ${max} UTF-8 bytes.`);
  return value.trim();
}
export function validateExperiment(input) {
  if (
    !input ||
    !Array.isArray(input.documents) ||
    input.documents.length < 3 ||
    input.documents.length > 12
  )
    throw new Error("Use 3–12 documents.");
  const seen = new Set();
  const documents = input.documents.map((d) => {
    if (
      !d ||
      typeof d.id !== "string" ||
      !/^D[1-9][0-9]?$/.test(d.id) ||
      seen.has(d.id)
    )
      throw new Error("Document IDs must be unique D1–D99.");
    seen.add(d.id);
    return {
      id: d.id,
      title: clean(d.title, "Document title", 120),
      text: clean(d.text, "Document text", 1600),
    };
  });
  if (documents.reduce((n, d) => n + bytes(d.title + "\n" + d.text), 0) > 12000)
    throw new Error("Keep the full document corpus within 12 KB.");
  if (
    !Array.isArray(input.queries) ||
    input.queries.length < 1 ||
    input.queries.length > 5
  )
    throw new Error("Use 1–5 test queries.");
  const qids = new Set();
  const queries = input.queries.map((q) => {
    if (
      !q ||
      typeof q.id !== "string" ||
      !/^Q[1-9][0-9]?$/.test(q.id) ||
      qids.has(q.id)
    )
      throw new Error("Query IDs must be unique Q1–Q99.");
    qids.add(q.id);
    const relevantIds = q.relevantIds == null ? null : q.relevantIds;
    if (
      relevantIds !== null &&
      (!Array.isArray(relevantIds) ||
        !relevantIds.length ||
        relevantIds.length > documents.length ||
        new Set(relevantIds).size !== relevantIds.length ||
        relevantIds.some((id) => !seen.has(id)))
    )
      throw new Error(
        "Select known relevant documents, or leave the query unlabeled.",
      );
    return {
      id: q.id,
      text: clean(q.text, "Query", 300),
      relevantIds: relevantIds === null ? null : [...relevantIds].sort(),
    };
  });
  if (
    !Number.isInteger(input.topK) ||
    input.topK < 1 ||
    input.topK > Math.min(5, documents.length)
  )
    throw new Error("Top K must be 1–5 and no larger than the corpus.");
  if (![0, 0.25, 0.5, 0.75, 1].includes(input.vectorWeight))
    throw new Error("Choose a supported vector weight.");
  return {
    documents,
    queries,
    topK: input.topK,
    vectorWeight: input.vectorWeight,
  };
}
