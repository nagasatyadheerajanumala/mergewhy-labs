import { createHash } from "node:crypto";
import { createClerkClient } from "@clerk/backend";
import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { DynamoStore } from "./dynamo.mjs";
import { createAPI } from "./core.mjs";
import { runtime } from "./runtime.mjs";
const store = new DynamoStore(),
  sfn = new SFNClient({});
export async function handler(event) {
  // API Gateway attaches the configured CORS headers. Preflight carries no
  // bearer token and must not enter session validation or load credentials.
  if (event.requestContext.http.method === "OPTIONS")
    return { statusCode: 204, body: "" };
  const settings = await runtime(),
    origins = (process.env.WEB_ORIGINS || "").split(",");
  const request = new Request(
    "https://" +
      event.requestContext.domainName +
      event.rawPath +
      (event.rawQueryString ? "?" + event.rawQueryString : ""),
    {
      method: event.requestContext.http.method,
      headers: event.headers,
      body: ["GET", "HEAD"].includes(event.requestContext.http.method)
        ? undefined
        : event.isBase64Encoded
          ? Buffer.from(event.body || "", "base64")
          : event.body,
    },
  );
  const api = createAPI({
    store,
    configured: () =>
      Boolean(
        settings.OPENAI_API_KEY &&
        settings.CLERK_SECRET_KEY &&
        settings.CLERK_PUBLISHABLE_KEY &&
        Number(process.env.MODEL_DAILY_CAP_USD) > 0,
      ),
    authenticate: async (req) => {
      if (!settings.CLERK_SECRET_KEY || !settings.CLERK_PUBLISHABLE_KEY)
        return null;
      const state = await createClerkClient({
        secretKey: settings.CLERK_SECRET_KEY,
        publishableKey: settings.CLERK_PUBLISHABLE_KEY,
      }).authenticateRequest(req, {
        authorizedParties: origins,
        acceptsToken: "session_token",
      });
      return state.isAuthenticated ? state.toAuth().userId : null;
    },
    start: async (input) => {
      try {
        await sfn.send(
          new StartExecutionCommand({
            stateMachineArn: process.env.WORKFLOW_ARN,
            name:
              createHash("sha256")
                .update(input.ownerId)
                .digest("hex")
                .slice(0, 16) +
              "-" +
              input.id,
            input: JSON.stringify(input),
          }),
        );
      } catch (e) {
        if (e.name !== "ExecutionAlreadyExists") throw e;
      }
    },
  });
  const r = await api(request);
  return {
    statusCode: r.status,
    headers: Object.fromEntries(r.headers),
    body: await r.text(),
  };
}
