import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdtemp,
  mkdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { discover } from "../dist/packages/adapters/src/discovery.js";
import { inspectPostgres } from "../dist/packages/core/src/lexical.js";
import {
  declaredPostgres,
  limits,
  orderMigrations,
} from "../dist/packages/core/src/migrations.js";

test("orders numerically and reports duplicate ordinals and gaps", () => {
  const result = orderMigrations([
    "10_end.sql",
    "02_a.sql",
    "2_b.sql",
    "1_start.sql",
  ]);
  assert.deepEqual(
    result.files.map((file) => file.ordinal),
    [1, 2, 2, 10],
  );
  assert.deepEqual(result.duplicates, [2]);
  assert.deepEqual(result.gaps, [{ after: 2, before: 10 }]);
});
test("rejects ambiguous filenames and excessive file counts", () => {
  assert.throws(
    () => orderMigrations(["../1_test.sql"]),
    /UNSUPPORTED_FILENAME/,
  );
  assert.throws(
    () => orderMigrations(Array(limits.files + 1).fill("1_a.sql")),
    /FILE_LIMIT/,
  );
});
test("engine version remains declared and cannot enable execution", () => {
  assert.equal(declaredPostgres("16.4").execution, "unsupported");
  assert.throws(() => declaredPostgres("latest"), /INVALID_DECLARED_VERSION/);
});
test("lexical inspection handles strings, identifiers, comments and dollar bodies", () => {
  const sql =
    "/* a /* b; */ c */ SELECT 'a;''b', \"x;y\"; SELECT $tag$a;b$tag$;";
  const report = inspectPostgres(sql);
  assert.equal(report.status, "partial");
  assert.equal(report.spans.length, 2);
  assert.equal(report.executable, false);
  assert.equal(
    sql.slice(report.spans[0].start, report.spans[0].end),
    "SELECT 'a;''b', \"x;y\";",
  );
});
test("escaped strings and comments do not split at embedded semicolons", () => {
  assert.equal(
    inspectPostgres("SELECT E'a\\';b'; -- ;\nSELECT 2;").spans.length,
    2,
  );
});
test("unsafe, ambiguous and malformed syntax never provides runnable spans", () => {
  for (const sql of [
    "COPY a FROM STDIN;",
    "\\i other.sql",
    "SELECT 'open",
    "/* open",
    "SELECT $$open",
    "SELECT 'a\\b';",
    "SELECT $1;",
  ]) {
    const report = inspectPostgres(sql);
    assert.notEqual(report.status, "partial");
    assert.deepEqual(report.spans, []);
    assert.equal(report.executable, false);
  }
});
test("comment-only input has no statements", () => {
  assert.deepEqual(inspectPostgres("-- ;\n/* ; */").spans, []);
});
test("discovery hashes exact bytes and never exports SQL literals", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-")));
  try {
    await mkdir(join(root, "migrations"));
    const sql = "SELECT 'SECRET_CANARY';\r\n";
    await writeFile(join(root, "migrations", "1_init.sql"), sql);
    const report = await discover(root, "migrations", "16");
    assert.equal(
      report.migrations[0].sha256,
      createHash("sha256").update(sql).digest("hex"),
    );
    assert.equal(report.totalBytes, Buffer.byteLength(sql));
    assert.equal(JSON.stringify(report).includes("SECRET_CANARY"), false);
    await assert.rejects(
      discover(root, "../outside", "16"),
      /INVALID_DIRECTORY/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("discovery blocks oversized files and symbolic links", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-")));
  try {
    await mkdir(join(root, "migrations"));
    const path = join(root, "migrations", "1_init.sql");
    await writeFile(path, Buffer.alloc(limits.bytes + 1));
    await assert.rejects(discover(root, "migrations", "16"), /BYTE_LIMIT/);
    await rm(path);
    const outside = join(root, "outside.sql");
    await writeFile(outside, "SELECT 1;");
    try {
      await symlink(outside, path, "file");
    } catch (error) {
      if (process.platform === "win32" && error.code === "EPERM") {
        t.skip("Windows symlink creation requires privileges");
        return;
      }
      throw error;
    }
    await assert.rejects(discover(root, "migrations", "16"), /UNSAFE_FILE/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects invalid UTF-8 without returning a report", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-")));
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "migrations", "1_init.sql"),
      Buffer.from([0xff, 0xfe]),
    );
    await assert.rejects(discover(root, "migrations", "16"), TypeError);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
