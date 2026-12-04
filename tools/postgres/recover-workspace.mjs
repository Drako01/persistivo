// Cleanup uses the same receipt validation and explicit review as the product.
import { interactiveRelational } from "../../dist/packages/cli/src/relational-command.js";
const args = process.argv.slice(2);
if (!process.stdin.isTTY || !process.stdout.isTTY || args.some(a => a.startsWith("--"))) {
  console.error("INTERACTIVE_APPROVAL_REQUIRED");
  process.exitCode = 4;
} else {
  const code = await interactiveRelational(["workspace-cleanup", ...args]);
  process.exitCode = code === 3 ? 0 : code;
}
