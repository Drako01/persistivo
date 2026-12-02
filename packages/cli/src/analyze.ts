import { discover } from "../../adapters/src/discovery.js";

async function main() {
  const [root, directory, version, ...extra] = process.argv.slice(2);
  if (!root || !directory || !version || extra.length > 0) {
    console.error(
      "Usage: pnpm analyze <project-root> <migration-directory> <postgres-version>",
    );
    process.exitCode = 2;
    return;
  }
  try {
    const report = await discover(root, directory, version);
    console.log(JSON.stringify(report, null, 2));
    // Partial lexical evidence cannot satisfy a release or execution gate.
    process.exitCode = 3;
  } catch {
    // Never emit raw filesystem errors, absolute paths or SQL.
    console.error("ANALYSIS_BLOCKED");
    process.exitCode = 4;
  }
}
void main();
