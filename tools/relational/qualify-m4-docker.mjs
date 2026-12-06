// Owner qualification runner for the M3–M5 relational Docker matrix.
// The steps are defined once in docker-matrix.mjs; engine lanes run concurrently.
import assert from "node:assert/strict";
import { runMatrix } from "./docker-matrix.mjs";

const [postgres, mysql, mariadb] = process.argv.slice(2);
assert.equal(process.argv.length, 5);
const sha = await runMatrix({ postgres, mysql, mariadb });
console.log("M3_DOCKER_MATRIX=PASS SOURCE_SHA=" + sha);
console.log("M4_DOCKER_MATRIX=PASS SOURCE_SHA=" + sha);
console.log("M5_SERVER_MATRIX=PASS SOURCE_SHA=" + sha);
