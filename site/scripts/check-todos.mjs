// Fails when the built site still shows a TODO marker (missing contact email,
// AI provider, retention period...). `pnpm run deploy` runs it after the build.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = "dist";
const files = readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith(".html"));
let found = 0;
for (const file of files) {
  const html = readFileSync(join(dir, String(file)), "utf8");
  const hits = html.match(/<mark class="todo"[^>]*>[^<]*<\/mark>/g) ?? [];
  const unique = [...new Set(hits.map((h) => h.replace(/<[^>]+>/g, "")))];
  if (unique.length) {
    found += unique.length;
    console.error(`${String(file)}: ${unique.join("; ")}`);
  }
}
if (found) {
  console.error(`\n${found} TODO marker(s) left in the build. Resolve them before deploying.`);
  process.exit(1);
}
console.log("No TODO markers in dist/.");
