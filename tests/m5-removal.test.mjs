import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  mkdir,
  writeFile,
  readFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readM5Selection } from "../dist/packages/adapters/src/m5-selection.js";
import {
  previewM5Archive,
  storeM5Archive,
  previewM5ArchiveRemoval,
  removeM5Archive,
} from "../dist/packages/adapters/src/m5-history.js";
import {
  previewM5Export,
  storeM5Export,
  previewM5ExportRemoval,
  removeM5Export,
} from "../dist/packages/adapters/src/m5-export.js";

test("approved removal of reproducible redacted reports preserves original migration", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m5-remove-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const sql = "CREATE TABLE customers (id INTEGER PRIMARY KEY);";
    const path = join(root, "migrations", "001_create.sql");
    await writeFile(path, sql);
    await writeFile(
      join(root, "selection.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "static",
        engine: "sqlite",
        version: "3.49.1",
        directory: "migrations",
      }),
    );
    const report = await readM5Selection(root, "selection.json");
    const archive = await previewM5Archive(root, report);
    await storeM5Archive(root, report, archive.approvalSha256);
    const preview = await previewM5ArchiveRemoval(root, "selection.json", true);
    await assert.rejects(
      removeM5Archive(root, "selection.json", "0".repeat(64), () => true, true),
      /APPROVAL/,
    );
    await assert.rejects(
      removeM5Archive(
        root,
        "selection.json",
        preview.approvalSha256,
        () => false,
        true,
      ),
      /CANCELLED/,
    );
    assert.equal(
      (
        await removeM5Archive(
          root,
          "selection.json",
          preview.approvalSha256,
          () => true,
          true,
        )
      ).deleted,
      true,
    );
    await assert.rejects(readFile(join(root, archive.filename)), /ENOENT/);
    for (const format of ["markdown", "junit"]) {
      const out = await previewM5Export(root, report, format);
      await storeM5Export(root, report, format, out.approvalSha256);
      const removal = await previewM5ExportRemoval(
        root,
        "selection.json",
        format,
        true,
      );
      await assert.rejects(
        removeM5Export(
          root,
          "selection.json",
          format,
          removal.approvalSha256,
          () => false,
          true,
        ),
        /CANCELLED/,
      );
      assert.equal(
        (
          await removeM5Export(
            root,
            "selection.json",
            format,
            removal.approvalSha256,
            () => true,
            true,
          )
        ).deleted,
        true,
      );
      await assert.rejects(readFile(join(root, out.filename)), /ENOENT/);
    }
    assert.equal(await readFile(path, "utf8"), sql);
    const stored = await storeM5Archive(root, report, archive.approvalSha256);
    await writeFile(
      join(root, "import.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "import",
        file: stored.filename,
        sha256: report.sha256,
      }),
    );
    await assert.rejects(
      previewM5ArchiveRemoval(root, "import.json", true),
      /PROVENANCE/,
    );
    await writeFile(path, sql + "\nDROP TABLE customers;");
    await assert.rejects(previewM5ArchiveRemoval(root, "selection.json", true));
    assert.ok(
      (await readFile(join(root, archive.filename), "utf8")).includes(
        report.sha256,
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
