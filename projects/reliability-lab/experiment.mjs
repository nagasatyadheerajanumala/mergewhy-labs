import {
  actionState,
  proposalFor,
  decideAction,
} from "../../server/actions.mjs";

export async function checkpoint() {
  const state = actionState();
  state.proposal = await proposalFor(state, {
    summary: "Close the verified fix",
    actions: [{ taskId: "TASK-102", status: "done", reason: "QA confirmed" }],
  });
  return decideAction(
    { compareAndSwap: async () => true },
    {
      id: "review",
      ownerId: "fixture",
      status: "awaiting_approval",
      version: 1,
      state,
      events: [],
    },
    "approve",
    { version: 1, digest: state.proposal.digest },
  );
}

// Only the sandbox adapter knows ground truth. The client sees delivery or timeout.
export async function branch(snapshot, fault, policy) {
  if (
    !["none", "before", "after", "revoked", "revoked-in-flight"].includes(
      fault,
    ) ||
    !["stop", "reconcile"].includes(policy)
  )
    throw Error("Unknown scenario");
  let saved = structuredClone(snapshot),
    fired = false,
    attempts = 0;
  const trace = [];
  const store = {
    async compareAndSwap(old, next) {
      if (saved.version !== old.version) return false;
      saved = structuredClone(next);
      trace.push("saved " + saved.status);
      return true;
    },
  };
  const req = {
    version: snapshot.version,
    digest: snapshot.state.proposal.digest,
  };
  if (fault === "revoked") {
    await decideAction(store, saved, "permission", {
      version: saved.version,
      allowed: false,
    });
    fired = true;
  }
  async function send() {
    attempts++;
    if (!fired && fault === "revoked-in-flight") {
      fired = true;
      trace.push("lost request");
      await decideAction(store, saved, "permission", {
        version: saved.version,
        allowed: false,
      });
      return "timeout";
    }
    if (!fired && fault === "before") {
      fired = true;
      trace.push("lost request");
      return "timeout";
    }
    try {
      await decideAction(store, structuredClone(saved), "execute", req);
    } catch (e) {
      if (e.status !== 409) throw e;
      trace.push("conflict");
      return "blocked";
    }
    if (!fired && fault === "after") {
      fired = true;
      trace.push("lost response");
      return "timeout";
    }
    return "confirmed";
  }
  let result = await send();
  if (result === "timeout" && policy === "reconcile") {
    const read = structuredClone(saved);
    trace.push("read " + read.status);
    if (
      read.status === "complete" &&
      read.events.some(
        (e) =>
          e.stage === "execute" &&
          e.input.digest === req.digest &&
          e.input.version === req.version,
      )
    )
      result = "confirmed";
    else if (
      read.status === "approved" &&
      read.version === req.version &&
      read.state.proposal.digest === req.digest
    )
      result = await send();
    else if (!read.state.canExecute) result = "blocked";
    else result = "unresolved";
  }
  const writes = saved.events.filter((e) => e.stage === "execute").length;
  return {
    fault,
    policy,
    fired,
    attempts,
    writes,
    result,
    revision: saved.state.boardRevision,
    task: saved.state.tasks.find((t) => t.id === "TASK-102").status,
    trace,
  };
}
