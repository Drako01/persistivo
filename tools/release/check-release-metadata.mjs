// Pre-merge metadata gate. Actual qualification and publication remain independent.
import { readFileSync } from "node:fs";
import { validateReleaseMetadata } from "./release-plan.mjs";

const version = validateReleaseMetadata({
  manifest: JSON.parse(readFileSync("package.json", "utf8")),
  changelog: readFileSync("CHANGELOG.md", "utf8"),
  acceptance: JSON.parse(readFileSync("release/acceptance.json", "utf8")),
});
console.log("RELEASE_METADATA=PASS " + version);
