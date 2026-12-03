// Keep the operator tool on the canonical CLI/service path.
import { interactiveRelational } from "../../dist/packages/cli/src/relational-command.js";
const args = process.argv.slice(2);
if (!process.stdin.isTTY || !process.stdout.isTTY || args.some(a => a.startsWith("--"))) {
  console.error("INTERACTIVE_APPROVAL_REQUIRED");
  process.exitCode = 4;
} else {
  process.exitCode = await interactiveRelational(["workspace-rehearse", ...args]);
}
