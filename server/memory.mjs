// Local fixtures and tests only. Production Lambda entry points never import this.
import { ScoutError } from "../packages/scout/common.mjs";
import { dayKey } from "./core.mjs";
export class MemoryStore {
  runs = new Map();
  usage = new Map();
  counts = new Map();
  async get(owner, id) {
    const r = this.runs.get(owner + ":" + id);
    return r && r.expiresAt > Date.now() / 1000 ? structuredClone(r) : null;
  }
  async list(owner) {
    return [...this.runs.values()]
      .filter((r) => r.ownerId === owner && r.expiresAt > Date.now() / 1000)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => structuredClone(r));
  }
  async compareAndSwap(before, after) {
    const current = this.runs.get(before.ownerId+":"+before.id);
    if (!current || current.expiresAt <= Date.now()/1000 || current.version !== before.version || current.status !== before.status) return false;
    this.runs.set(before.ownerId+":"+before.id,structuredClone(after));
    return true;
  }
  async create(run) {
    if (this.runs.has(run.ownerId + ":" + run.id)) return false;
    const key = run.ownerId + ":" + dayKey();
    const n = this.counts.get(key) || 0;
    if (n >= 5)
      throw new ScoutError(
        "Your five daily trials are used. Come back tomorrow.",
        429,
      );
    this.counts.set(key, n + 1);
    this.runs.set(run.ownerId + ":" + run.id, structuredClone(run));
    return true;
  }
  async acquire(run) {
    const r = this.runs.get(run.ownerId + ":" + run.id);
    if (
      r.lease ||
      r.version !== run.version ||
      !["queued", "running"].includes(r.status)
    )
      return null;
    const lease = crypto.randomUUID();
    Object.assign(r, { lease, status: "running" });
    return lease;
  }
  async finish(run, lease, state, status, event) {
    const r = this.runs.get(run.ownerId + ":" + run.id);
    if (r?.lease !== lease || r.status !== "running") return;
    Object.assign(r, {
      state: structuredClone(state),
      status,
      version: r.version + 1,
      events: [...r.events, event],
      lease: null,
    });
  }
  async reserve(id, amount, cap) {
    const used = [...this.usage.values()].reduce((a, b) => a + b.amount, 0);
    if (this.usage.has(id) || used + amount > cap)
      throw new ScoutError(
        "The shared daily demo allowance is used. Come back tomorrow.",
        429,
      );
    this.usage.set(id, { amount, settled: false });
  }
  async settle(id, amount, reserved) {
    if (amount < 0 || !Number.isSafeInteger(amount) || amount > reserved)
      throw new ScoutError("Usage exceeded the reserved allowance.", 502);
    const r = this.usage.get(id);
    if (r && !r.settled) Object.assign(r, { amount, settled: true });
  }
  async cancel(owner, id) {
    const r = this.runs.get(owner + ":" + id);
    if (r && ["running", "queued"].includes(r.status))
      Object.assign(r, { status: "cancelled", lease: null });
  }
  async fail(owner, id, message) {
    const r = this.runs.get(owner + ":" + id);
    if (r && ["running", "queued"].includes(r.status)) {
      r.status = "failed";
      r.lease = null;
      r.state.errors.push({ stage: r.state.stage, message });
    }
  }
}
