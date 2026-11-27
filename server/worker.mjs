import { DynamoStore } from "./dynamo.mjs";
import { stepRun, dayKey } from "./core.mjs";
import { runtime } from "./runtime.mjs";
import { OpenAIProvider } from "../packages/scout/provider.mjs";
import { readSource } from "../packages/scout/sources.mjs";
import { publicFetch } from "./public-fetch.mjs";
const store = new DynamoStore();
export async function handler(input) {
  if (input.failed) {
    await store.fail(
      input.ownerId,
      input.id,
      "The background workflow stopped. Available findings were saved; paid steps were not retried.",
    );
    return { ...input, done: true };
  }
  const settings = await runtime();
  // Preserve the reservation day even when a model response crosses midnight.
  const reservations = new Map();
  const accounting = Object.create(store);
  accounting.reserve = async (id, amount, cap) => {
    const day = dayKey();
    await store.reserve(day + ":" + id, amount, cap);
    reservations.set(id, day);
  };
  accounting.settle = (id, amount, reserved) =>
    store.settle(reservations.get(id) + ":" + id, amount, reserved);
  return stepRun({
    store: accounting,
    provider: new OpenAIProvider(settings.OPENAI_API_KEY),
    sourceReader: (source, id, question) =>
      readSource(source, id, question, publicFetch),
    ownerId: input.ownerId,
    id: input.id,
    cap: Math.floor(Number(process.env.MODEL_DAILY_CAP_USD || 0) * 1e6),
  });
}
