import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  rm,
  readdir,
  lstat,
  readFile,
  link,
  unlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  publishPrivateReceipt,
  verifyPrivateReceiptLinks,
} from "../dist/packages/adapters/src/private-receipt-publication.js";

test(
  "private receipt publication is immutable, single-linked and never overwrites",
  { skip: process.platform === "win32" },
  async () => {
    const dir = await mkdtemp(join(await realpath(tmpdir()), "m3-private-"));
    try {
      const store = {
        dir,
        verify: async () => {
          assert.equal(await realpath(dir), dir);
        },
      };
      const name = "receipt.json";
      await publishPrivateReceipt(store, name, '{"original":true}\n');
      await assert.rejects(
        publishPrivateReceipt(store, name, '{"replacement":true}\n'),
        { code: "EEXIST" },
      );
      const info = await lstat(join(dir, name));
      assert.equal(info.nlink, 1);
      assert.equal(info.mode & 0o077, 0);
      assert.equal(
        await readFile(join(dir, name), "utf8"),
        '{"original":true}\n',
      );
      assert.deepEqual(await readdir(dir), [name]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);

test(
  "interrupted private hard-link publication can be verified without trusting external aliases",
  { skip: process.platform === "win32" },
  async () => {
    const dir = await mkdtemp(
      join(await realpath(tmpdir()), "m3-receipt-link-"),
    );
    try {
      const store = {
        dir,
        verify: async () => {
          assert.equal(await realpath(dir), dir);
        },
      };
      await publishPrivateReceipt(store, "receipt.json", '{"valid":true}');
      const final = join(dir, "receipt.json"),
        temp = join(dir, ".receipt-" + "a".repeat(32) + ".tmp"),
        foreign = join(dir, "foreign.json");
      await link(final, temp);
      await verifyPrivateReceiptLinks(
        store,
        "receipt.json",
        await lstat(final, { bigint: true }),
      );
      await link(final, foreign);
      await assert.rejects(
        verifyPrivateReceiptLinks(
          store,
          "receipt.json",
          await lstat(final, { bigint: true }),
        ),
        /UNSAFE/,
      );
      await unlink(temp);
      await assert.rejects(
        verifyPrivateReceiptLinks(
          store,
          "receipt.json",
          await lstat(final, { bigint: true }),
        ),
        /UNSAFE/,
      );
      assert.equal(await readFile(final, "utf8"), '{"valid":true}');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);
