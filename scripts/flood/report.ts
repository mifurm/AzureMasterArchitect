import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { blockOf, reportBlocks, withBlock } from "../../src/shared/ministry/flood/report.js";

/**
 * Regenerates the figures of docs/rogue-call-flood.md that are counts over many days drawn from a seed (how often and how soon
 * a flood is noticed, how often the overload rule is declared on a day with no flood, the engine against the published baseline).
 *
 *   npm run flood:report             prints the three tables
 *   npm run flood:report -- --write  rewrites the three blocks between their markers in the documentation
 *   npm run flood:report -- --check  exits 1 when the documentation does not hold what the model gives now
 *
 * It takes about a minute. The same check runs as a test (src/shared/ministry/flood/report.test.ts).
 */

const documentPath = fileURLToPath(new URL("../../docs/rogue-call-flood.md", import.meta.url));
const mode = process.argv.includes("--write") ? "write" : process.argv.includes("--check") ? "check" : "print";

let document = readFileSync(documentPath, "utf8");
let stale = 0;
for (const [name, render] of Object.entries(reportBlocks)) {
  const table = render();
  if (mode === "print") {
    console.log(`\n${name}\n${table}`);
    continue;
  }
  if (blockOf(document, name) !== table) {
    stale += 1;
    console.log(`${name}: ${mode === "write" ? "rewritten" : "differs from the model"}`);
    if (mode === "write") document = withBlock(document, name, table);
  } else {
    console.log(`${name}: up to date`);
  }
}
if (mode === "write" && stale > 0) writeFileSync(documentPath, document);
if (mode === "check" && stale > 0) process.exit(1);
