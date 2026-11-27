import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  PutCommand,
  UpdateCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { ScoutError } from "../packages/scout/common.mjs";
import { dayKey } from "./core.mjs";
const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
export class DynamoStore {
  constructor(
    runs = process.env.RUNS_TABLE,
    usage = process.env.USAGE_TABLE,
    db = client,
  ) {
    this.runs = runs;
    this.usage = usage;
    this.db = db;
  }
  async get(ownerId, id) {
    const { Item } = await this.db.send(
      new GetCommand({
        TableName: this.runs,
        Key: { ownerId, id },
        ConsistentRead: true,
      }),
    );
    return Item && Item.expiresAt > Date.now() / 1000 ? Item : null;
  }
  async list(ownerId) {
    const items = [];
    let cursor;
    do {
      const page = await this.db.send(
        new QueryCommand({
          TableName: this.runs,
          KeyConditionExpression: "ownerId=:owner",
          ExpressionAttributeValues: { ":owner": ownerId },
          ProjectionExpression:
            "ownerId,id,#agent,question,#s,createdAt,expiresAt,conversationId,parentId,attachmentMetadata",
          ExpressionAttributeNames: { "#s": "status", "#agent": "agent" },
          ConsistentRead: true,
          ExclusiveStartKey: cursor,
        }),
      );
      items.push(...(page.Items || []));
      cursor = page.LastEvaluatedKey;
    } while (cursor);
    return items
      .filter((r) => r.expiresAt > Date.now() / 1000)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async compareAndSwap(before, after) {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.runs,
          Item: after,
          ConditionExpression:
            "version=:version AND #s=:status AND expiresAt>:now",
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: {
            ":version": before.version,
            ":status": before.status,
            ":now": Math.floor(Date.now() / 1000),
          },
        }),
      );
      return true;
    } catch (e) {
      if (e.name === "ConditionalCheckFailedException") return false;
      throw e;
    }
  }
  async create(run) {
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.usage,
                Key: { day: dayKey(), id: "user:" + run.ownerId },
                UpdateExpression: "SET expiresAt=:expires ADD amount :one",
                ConditionExpression:
                  run.agent === "retrieval-lab"
                    ? "attribute_not_exists(amount) OR amount<:limit OR amount<retrievalRunLimit"
                    : "attribute_not_exists(amount) OR amount<:limit",
                ExpressionAttributeValues: {
                  ":expires": Math.floor(Date.now() / 1000) + 8 * 86400,
                  ":one": 1,
                  ":limit": 5,
                },
              },
            },
            {
              Put: {
                TableName: this.runs,
                Item: run,
                ConditionExpression: "attribute_not_exists(id)",
              },
            },
          ],
        }),
      );
    } catch (e) {
      if (e.name === "TransactionCanceledException") {
        if (await this.get(run.ownerId, run.id)) return false;
        throw new ScoutError("Your daily trial allowance is used.", 429);
      }
      throw e;
    }
    return true;
  }
  async acquire(run) {
    if (run.lease) {
      if (run.leaseUntil < Date.now()) {
        await this.fail(
          run.ownerId,
          run.id,
          "A step was interrupted. Its paid request was not retried.",
        );
      }
      return null;
    }
    const lease = crypto.randomUUID();
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.runs,
          Key: { ownerId: run.ownerId, id: run.id },
          UpdateExpression: "SET lease=:lease,leaseUntil=:until,#s=:running",
          ConditionExpression:
            "version=:version AND attribute_not_exists(lease) AND (#s=:queued OR #s=:running)",
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: {
            ":lease": lease,
            ":until": Date.now() + 120000,
            ":version": run.version,
            ":queued": "queued",
            ":running": "running",
          },
        }),
      );
      return lease;
    } catch (e) {
      if (e.name === "ConditionalCheckFailedException") return null;
      throw e;
    }
  }
  async finish(run, lease, state, status, event) {
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.runs,
          Key: { ownerId: run.ownerId, id: run.id },
          UpdateExpression:
            "SET #state=:state,#s=:s,version=:next,events=list_append(events,:events) REMOVE lease,leaseUntil",
          ConditionExpression:
            "lease=:lease AND version=:version AND #s=:running",
          ExpressionAttributeNames: { "#state": "state", "#s": "status" },
          ExpressionAttributeValues: {
            ":state": state,
            ":s": status,
            ":next": run.version + 1,
            ":events": [event],
            ":lease": lease,
            ":version": run.version,
            ":running": "running",
          },
        }),
      );
    } catch (e) {
      if (e.name !== "ConditionalCheckFailedException") throw e;
    }
  }
  async reserve(id, amount, cap) {
    if (!Number.isSafeInteger(cap) || cap <= 0 || cap > 5000000)
      throw new ScoutError("Live model usage is paused.", 503);
    if (amount > cap)
      throw new ScoutError(
        "The shared daily allowance cannot cover this step.",
        429,
      );
    const day = id.slice(0, 10),
      reservationId = id.slice(11),
      expiresAt = Math.floor(Date.now() / 1000) + 8 * 86400;
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.usage,
                Key: { day, id: "total" },
                UpdateExpression: "SET expiresAt=:expires ADD amount :amount",
                ConditionExpression:
                  "attribute_not_exists(amount) OR amount<=:remaining",
                ExpressionAttributeValues: {
                  ":expires": expiresAt,
                  ":amount": amount,
                  ":remaining": cap - amount,
                },
              },
            },
            {
              Put: {
                TableName: this.usage,
                Item: {
                  day,
                  id: reservationId,
                  amount,
                  settled: false,
                  expiresAt,
                },
                ConditionExpression: "attribute_not_exists(id)",
              },
            },
          ],
        }),
      );
    } catch (e) {
      if (e.name === "TransactionCanceledException")
        throw new ScoutError(
          "The shared daily allowance is used or this step is already reserved.",
          429,
        );
      throw e;
    }
  }
  async settle(id, amount, reserved) {
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > reserved)
      throw new ScoutError("Usage exceeded the reserved allowance.", 502);
    // Reservation may cross midnight. Its original day is embedded by the worker.
    const day = id.slice(0, 10);
    const reservationId = id.slice(11);
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.usage,
              Key: { day, id: reservationId },
              UpdateExpression: "SET amount=:amount,settled=:yes",
              ConditionExpression: "settled=:no",
              ExpressionAttributeValues: {
                ":amount": amount,
                ":yes": true,
                ":no": false,
              },
            },
          },
          {
            Update: {
              TableName: this.usage,
              Key: { day, id: "total" },
              UpdateExpression: "ADD amount :refund",
              ExpressionAttributeValues: { ":refund": amount - reserved },
            },
          },
        ],
      }),
    );
  }
  async cancel(ownerId, id) {
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.runs,
          Key: { ownerId, id },
          UpdateExpression: "SET #s=:cancelled REMOVE lease,leaseUntil",
          ConditionExpression: "#s=:running OR #s=:queued",
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: {
            ":cancelled": "cancelled",
            ":running": "running",
            ":queued": "queued",
          },
        }),
      );
    } catch (e) {
      if (e.name !== "ConditionalCheckFailedException") throw e;
    }
  }
  async fail(ownerId, id, message) {
    const run = await this.get(ownerId, id);
    if (!run || !["running", "queued"].includes(run.status)) return;
    run.state.errors.push({ stage: run.state.stage, message });
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.runs,
          Key: { ownerId, id },
          UpdateExpression:
            "SET #s=:failed,#state=:state REMOVE lease,leaseUntil",
          ConditionExpression: "version=:v AND (#s=:running OR #s=:queued)",
          ExpressionAttributeNames: { "#s": "status", "#state": "state" },
          ExpressionAttributeValues: {
            ":failed": "failed",
            ":state": run.state,
            ":v": run.version,
            ":running": "running",
            ":queued": "queued",
          },
        }),
      );
    } catch (e) {
      if (e.name !== "ConditionalCheckFailedException") throw e;
    }
  }
}
