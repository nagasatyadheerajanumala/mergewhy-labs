import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from "@aws-sdk/client-secrets-manager";
const sm = new SecretsManagerClient({});
let cache,
  until = 0;
export async function runtime() {
  if (cache && until > Date.now()) return cache;
  const r = await sm.send(
    new GetSecretValueCommand({ SecretId: process.env.RUNTIME_SECRET_ARN }),
  );
  cache = JSON.parse(r.SecretString || "{}");
  until = Date.now() + 60000;
  return cache;
}
