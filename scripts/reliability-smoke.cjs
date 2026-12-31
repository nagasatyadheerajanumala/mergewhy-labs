const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  try {
    const page = await browser.newPage({
      viewport: { width: 1320, height: 1050 },
    });
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.url().includes("/api/") && page.url().includes("reliability.html"))
        errors.push(r.url());
    });
    await page.goto(process.argv[2] || "http://127.0.0.1:4198/", {
      waitUntil: "domcontentloaded",
    });
    await page.getByText("Open Reliability Lab").click();
    const click = (name) => page.getByRole("button", { name }).first().click();
    await page.locator(".confirmed").waitFor();
    assert.equal(await page.locator(".player code").textContent(), "5 / 5");
    if (process.env.SHOTS)
      await page.screenshot({ path: "../desktop.png", fullPage: true });
    for (const [name, result, writes] of [
      ["Lost request", "confirmed", [0, 1]],
      ["Lost response", "confirmed", [1, 1]],
      ["Permission revoked", "blocked", [0, 0]],
      ["Revoked in flight", "blocked", [0, 0]],
      ["Clean control", "confirmed", [1, 1]],
    ]) {
      await click(name);
      await click("Run comparison");
      await page.getByText("Comparison complete").waitFor();
      assert.equal(
        await page.locator(".card .status").last().textContent(),
        result,
      );
      assert.deepEqual(
        await page
          .locator(".card .metric:nth-of-type(3) strong")
          .allTextContents(),
        writes.map(String),
      );
      if (name.startsWith("Lost") || name.startsWith("Revoked")) {
        await click("Rewind to timeout");
        await click("Fork & reconcile");
        await page.getByText("Comparison complete").waitFor();
        assert.equal(
          await page.locator(".status").last().textContent(),
          result,
        );
      }
      console.log(name, "passed");
    }
    await click("Rewind to approval");
    await click("Next step");
    await click("Previous step");
    assert.equal(await page.locator("input").inputValue(), "0");
    await click("Play timeline");
    await click("Pause");
    await page.reload({ waitUntil: "domcontentloaded" });
    await click("History (8)");
    await page.locator(".history button").last().click();
    await page.getByText("Comparison complete").waitFor();
    await page.locator("summary").first().click();
    const dl = page.waitForEvent("download");
    await click("Export JSON");
    const json = JSON.parse(fs.readFileSync(await (await dl).path(), "utf8"));
    assert.equal(json.scenario, "before");
    assert.equal(json.branches[1].outcome.writes, 1);
    for (const width of [375, 320, 768, 1024]) {
      await page.setViewportSize({ width, height: 810 });
      if (process.env.SHOTS && width === 375)
        await page.screenshot({ path: "../mobile.png", fullPage: true });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        "overflow " + width,
      );
    }
    assert.deepEqual(errors, []);
    console.log("Playback, history, export, widths, runtime checks passed");
  } finally {
    await browser.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
