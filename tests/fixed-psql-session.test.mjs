import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { fixedPsqlSession } from "../dist/packages/adapters/src/fixed-psql-session.js";
const sql = "ALTER TABLE fixed ADD COLUMN id integer";
function fake(mode) {
  const code =
    'const readline=require("node:readline"); const mode=process.argv[1]; const rl=readline.createInterface({input:process.stdin}); rl.on("line",line=>{if(line.startsWith("\\\\echo ")){const marker=line.slice(6);if(mode==="ok")console.log(marker);else if(mode==="extra")console.log("unexpected\\n"+marker);else if(mode==="error"){console.error("ERROR:  23502: PRIVATE_CANARY");process.exit(3);}else if(mode==="unknown")process.exit(1);}});';
  const child = spawn(process.execPath, ["-e", code, mode], {
    stdio: ["pipe", "pipe", "pipe"],
    shell: false,
  });
  return fixedPsqlSession(child, [sql]);
}
test("session acknowledges each exact fixed statement, rejects non-allowlisted and invalid timeout", async () => {
  const s = fake("ok");
  try {
    assert.deepEqual(await s.execute("DROP TABLE external", 1000), {
      kind: "unknown",
    });
    assert.deepEqual(await s.execute(sql, 0), { kind: "unknown" });
    assert.deepEqual(await s.execute(sql, 5000), { kind: "success" });
    assert.deepEqual(await s.execute(sql, 5000), { kind: "success" });
  } finally {
    assert.equal(await s.close(), true);
  }
});
test("expected SQLSTATE is preserved without stderr or user text", async () => {
  const s = fake("error");
  try {
    assert.deepEqual(await s.execute(sql, 5000), {
      kind: "sql-error",
      sqlState: "23502",
    });
  } finally {
    assert.equal(await s.close(), true);
  }
});
for (const mode of ["extra", "unknown"])
  test("unexpected child output or exit is unknown: " + mode, async () => {
    const s = fake(mode);
    try {
      assert.deepEqual(await s.execute(sql, 5000), { kind: "unknown" });
    } finally {
      assert.equal(await s.close(), false);
    }
  });
test("timeout kills owned child, no retry or concurrent execution", async () => {
  const s = fake("stall");
  try {
    const p = s.execute(sql, 100);
    assert.deepEqual(await s.execute(sql, 5000), { kind: "unknown" });
    assert.deepEqual(await p, { kind: "unknown" });
    assert.deepEqual(await s.execute(sql, 5000), { kind: "unknown" });
  } finally {
    assert.equal(await s.close(), false);
  }
});
