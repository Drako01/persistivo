import { createInterface } from "node:readline/promises";
import {
  previewArchiveRemoval,
  removeReviewArchive,
} from "../../dist/packages/adapters/src/archive-retention.js";
const [root, source, ...rest] = process.argv.slice(2);
if (
  !root ||
  !source ||
  rest.length ||
  !process.stdin.isTTY ||
  !process.stdout.isTTY
) {
  console.error(
    "Usage (interactive only): node tools/evidence/remove-review.mjs ROOT SOURCE_JOURNAL_JSON",
  );
  process.exitCode = 2;
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const preview = await previewArchiveRemoval(root, source);
    console.log(JSON.stringify(preview, null, 2));
    const answer = await rl.question(
      "Delete only the reproducible redacted review export? Type exact approval SHA-256: ",
    );
    if (answer.trim() !== preview.approvalSha256) {
      process.exitCode = 4;
    } else
      console.log(
        JSON.stringify(
          await removeReviewArchive(root, source, answer.trim()),
          null,
          2,
        ),
      );
  } catch {
    console.error("ARCHIVE_REMOVAL_BLOCKED");
    process.exitCode = 4;
  } finally {
    rl.close();
  }
}
