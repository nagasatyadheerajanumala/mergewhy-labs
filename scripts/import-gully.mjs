import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
const root = process.argv[2];
if (!root) throw Error("Pass a local checkout of gully-cricket v0.4.0");
const read = (name) => readFileSync(join(root, "docs", name), "utf8");
const repo = "https://github.com/nagasatyadheerajanumala/gully-cricket";
const html = read("lab.html")
  .replaceAll("48.png", "/gully/48.png")
  .replace('src="lab.js"', 'src="/gully/lab-0.4.0.js"')
  .replace('href="index.html"', 'href="/"')
  .replace(
    'href="index.html"',
    'href="https://nagasatyadheerajanumala.github.io/gully-cricket/"',
  )
  .replace("</header>", '<a href="/">← MergeWhy Labs</a></header>')
  .replace(
    "<footer>",
    `<footer><a href="${repo}/releases/tag/v0.4.0">Get the Chrome extension ↗</a><a href="/gully/LICENSE.txt">License</a></footer><footer>`,
  )
  .replace(
    "<title>Chase Lab · Gully Cricket</title>",
    "<title>Gully Cricket · Chase Lab | MergeWhy Labs</title>",
  );
if (
  html.includes('href="index.html"') ||
  !html.includes("Get the Chrome extension")
)
  throw Error("Review upstream markup");
mkdirSync("public/gully", { recursive: true });
writeFileSync("public/gully.html", html);
copyFileSync(join(root, "docs/48.png"), "public/gully/48.png");
copyFileSync(join(root, "LICENSE"), "public/gully/LICENSE.txt");
writeFileSync("public/gully/lab-0.4.0.js", read("lab.js"));
