import { pathToFileURL } from "node:url";
import {claim, cases, replayChallenge} from "../shared/challenge-demo.mjs";
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  console.log("Research Scout · deterministic evidence replay\n" + claim);
  for (const [label, host, passage] of cases) {
    const { result } = await replayChallenge(host, passage);
    console.log(label + " → " + result.verdict + "\n  " + result.reason);
  }
}
