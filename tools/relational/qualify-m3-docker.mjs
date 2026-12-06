// Owner qualification runner for the M3 relational Docker matrix.
// The steps are defined once in docker-matrix.mjs; engine lanes run concurrently.
// TLS source qualification and installed VSIX remain separate gates.
import assert from "node:assert/strict";
import { runMatrix } from "./docker-matrix.mjs";

const [postgres, mysql, mariadb] = process.argv.slice(2);
assert.equal(process.argv.length, 5);
const sha = await runMatrix({ postgres, mysql, mariadb }, ["m3"]);
console.log("M3_DOCKER_MATRIX=PASS SOURCE_SHA=" + sha);
