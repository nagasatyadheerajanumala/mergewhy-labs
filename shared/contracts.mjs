export const AGENTS = [
  {
    id: "research-scout",
    name: "Research Scout",
    status: "ready",
    architecture: "Plan · retrieve · verify",
    description: "Evidence-backed research with a deliberate second pass.",
  },
  {
    id: "retrieval-lab",
    name: "Retrieval Lab",
    status: "ready",
    architecture: "Retrieve · compare · evaluate",
    description: "Keyword, vector and hybrid retrieval on the same questions.",
  },
  {
    id: "action-review",
    name: "Action Review",
    status: "ready",
    architecture: "Propose · approve · execute",
    description: "Inspect an agent’s proposed actions before anything changes.",
  },
  {
    id: "agent-eval-lab",
    name: "Agent Eval Lab",
    status: "ready",
    architecture: "Define · compare · inspect",
    description: "Deterministic checks on recorded agent outputs and traces.",
  },
];
export const ATTACHMENT_LIMITS = {
  count: 3,
  fileBytes: 8192,
  totalBytes: 16384,
};
export const ATTACHMENT_EXTENSIONS = [
  "txt",
  "md",
  "csv",
  "json",
  "log",
  "yaml",
  "yml",
  "py",
  "js",
  "ts",
];
export function validateAttachments(input = []) {
  if (!Array.isArray(input) || input.length > ATTACHMENT_LIMITS.count)
    throw new Error("Attach up to 3 text files.");
  let total = 0;
  return input.map((file) => {
    if (
      !file ||
      typeof file.name !== "string" ||
      !file.name.trim() ||
      file.name.length > 120 ||
      /[\/\\\x00-\x1f]/.test(file.name)
    )
      throw new Error("Use a plain filename up to 120 characters.");
    if (
      !ATTACHMENT_EXTENSIONS.includes(file.name.split(".").pop().toLowerCase())
    )
      throw new Error(
        "Use text, Markdown, CSV, JSON, logs, YAML, Python, JavaScript or TypeScript files. PDFs and images are not supported yet.",
      );
    if (
      typeof file.text !== "string" ||
      !file.text.trim() ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/.test(file.text)
    )
      throw new Error(
        "Attachments must contain readable UTF-8 text, not binary data.",
      );
    const bytes = new TextEncoder().encode(file.text).length;
    total += bytes;
    if (
      bytes > ATTACHMENT_LIMITS.fileBytes ||
      total > ATTACHMENT_LIMITS.totalBytes
    )
      throw new Error("Use files up to 8 KB each and 16 KB total.");
    return { name: file.name, text: file.text, bytes };
  });
}
export function attachmentMetadata(files = []) {
  return files.map(({ name, bytes }) => ({ name, bytes }));
}
