import {cases, claim, replayChallenge} from "../shared/challenge-demo.mjs";
const select = document.querySelector("select");
const output = document.querySelector("output");
document.querySelector("#claim").textContent = claim;
cases.forEach(([label], index) => select.add(new Option(label, index)));
select.addEventListener("change", () => { output.textContent = ""; });
document.querySelector("form").addEventListener("submit", async event => {
  event.preventDefault();
  const [, host, citation] = cases[select.selectedIndex];
  const {result} = await replayChallenge(host, citation);
  output.textContent = result.verdict + " — " + result.reason;
});
