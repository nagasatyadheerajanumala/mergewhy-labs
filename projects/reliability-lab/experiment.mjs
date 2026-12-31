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
  return (await simulate(snapshot, fault, policy)).outcome;
}

// A timeout fork resumes from a private copy of the recorded board and request.
export async function simulate(snapshot, fault, policy, resume = null) {
  if (
    resume &&
    (resume.fault !== fault ||
      resume.observed !== "timeout" ||
      snapshot.state.proposal.digest !== resume.request.digest ||
      snapshot.version !== resume.request.version)
  )
    throw Error("Invalid recovery checkpoint");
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
  const frames = [];
  function record(label, observed, note) {
    frames.push({
      label,
      observed,
      note,
      fault,
      request: { ...req },
      board: structuredClone(saved),
      fired,
      attempts,
      trace: [...trace],
      writes: saved.events.filter((e) => e.stage === "execute").length,
    });
  }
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
  if (resume) {
    saved = structuredClone(resume.board);
    fired = resume.fired;
    attempts = resume.attempts;
    trace.push(...resume.trace);
  } else {
    record(
      "Approved",
      "approved",
      "The owner approved closing TASK-102 at board revision 0.",
    );
    record(
      "Dispatch",
      "pending",
      "The client sends the approved change with its original version and digest.",
    );
  }
  if (!resume && fault === "revoked") {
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
  let result = resume ? "timeout" : await send();
  if (!resume)
    record(
      result === "timeout"
        ? "Timeout"
        : result === "blocked"
          ? "Denied"
          : "Receipt",
      result,
      {
        before:
          "The request never reached the board. The client only sees a timeout.",
        after:
          "The board committed the change. The reply disappeared before the client received it.",
        "revoked-in-flight":
          "The request was lost and permission was revoked before recovery.",
        revoked:
          "Permission was removed after approval. Execution returned a conflict.",
        none: "The board saved one change and returned its receipt.",
      }[fault],
    );
  if (result === "timeout" && policy === "reconcile") {
    const read = structuredClone(saved);
    trace.push("read " + read.status);
    record(
      "Read back",
      "checking",
      "The client reads the saved review and checks the receipt, permission and version.",
    );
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
    ) {
      record(
        "Retry",
        "retrying",
        "Approval and version are unchanged. Retry once with the same request.",
      );
      result = await send();
    } else if (!read.state.canExecute) result = "blocked";
    else result = "unresolved";
  }
  const writes = saved.events.filter((e) => e.stage === "execute").length;
  record(
    {
      timeout: "Stopped",
      blocked: "Blocked",
      confirmed: "Confirmed",
      unresolved: "Unresolved",
    }[result],
    result,
    result === "timeout"
      ? "The client stopped without knowing whether the write succeeded."
      : result === "blocked"
        ? "No write was authorized. Fresh approval is required."
        : result === "unresolved"
          ? "The saved state is inconclusive. Escalate to a reviewer."
          : attempts > 1
            ? "One retry completed the task. The board changed once."
            : fault === "after"
              ? "The receipt matches the original request. No retry was needed."
              : "The approved change was confirmed.",
  );
  return {
    frames,
    outcome: {
      fault,
      policy,
      fired,
      attempts,
      writes,
      result,
      revision: saved.state.boardRevision,
      task: saved.state.tasks.find((t) => t.id === "TASK-102").status,
      trace,
    },
  };
}
