import { createHash } from "node:crypto";
import { exactContainerId } from "../../core/src/runtime-contract.js";
import type { DockerCommand } from "./docker-local.js";

const chunkSize = 48 * 1024;
const maxBytes = 16 * 1024 * 1024;
const paths = {
  mongodb: "/tmp/persistivo-fixture.archive",
  sqlserver: "/tmp/persistivo-fixture.bak",
} as const;
type Family = keyof typeof paths;
export type NativeArchive = { bytes: Buffer; sha256: string };
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const command = (id: string, shell: string) => [
  "container",
  "exec",
  "-i",
  exactContainerId(id),
  "/bin/sh",
  "-ec",
  shell,
];
function archivePath(family: Family) {
  if (!Object.hasOwn(paths, family)) throw Error("M9_ARCHIVE_FAMILY");
  return paths[family];
}
async function identity(call: DockerCommand, id: string, family: Family) {
  const path = archivePath(family);
  const raw = (
    await call(
      command(
        id,
        "test -f " +
          path +
          " && test ! -L " +
          path +
          " && stat -c %s " +
          path +
          " && sha256sum " +
          path,
      ),
      10000,
    )
  )
    .trim()
    .split("\n");
  if (raw.length !== 2 || !/^[1-9][0-9]{0,7}$/.test(raw[0] ?? ""))
    throw Error("M9_ARCHIVE_IDENTITY");
  const bytes = Number(raw[0]);
  const sha =
    /^([a-f0-9]{64})  \/tmp\/persistivo-fixture\.(?:archive|bak)$/.exec(
      raw[1] ?? "",
    )?.[1];
  if (!sha || bytes > maxBytes || raw[1] !== sha + "  " + path)
    throw Error("M9_ARCHIVE_LIMIT");
  return { bytes, sha256: sha };
}
export async function readOwnedArchive(
  call: DockerCommand,
  id: string,
  family: Family,
): Promise<NativeArchive> {
  const path = archivePath(family);
  const before = await identity(call, id, family);
  const parts: Buffer[] = [];
  let assembled: Buffer | undefined;
  try {
    for (let offset = 0; offset < before.bytes; offset += chunkSize) {
      const n = offset / chunkSize;
      const encoded = await call(
        command(
          id,
          "dd if=" +
            path +
            " bs=" +
            chunkSize +
            " skip=" +
            n +
            " count=1 status=none | base64 -w0",
        ),
        10000,
      );
      const bytes = Buffer.from(encoded, "base64");
      if (
        bytes.toString("base64") !== encoded ||
        bytes.length !== Math.min(chunkSize, before.bytes - offset)
      )
        throw Error("M9_ARCHIVE_TRANSPORT");
      parts.push(bytes);
    }
    const bytes = (assembled = Buffer.concat(parts));
    const after = await identity(call, id, family);
    if (
      bytes.length !== before.bytes ||
      digest(bytes) !== before.sha256 ||
      after.bytes !== before.bytes ||
      after.sha256 !== before.sha256
    )
      throw Error("M9_ARCHIVE_CHANGED");
    assembled = undefined;
    return { bytes, sha256: before.sha256 };
  } finally {
    for (const part of parts) part.fill(0);
    assembled?.fill(0);
  }
}
export function verifyNativeArchive(archive: NativeArchive) {
  if (
    !Buffer.isBuffer(archive.bytes) ||
    archive.bytes.length < 1 ||
    archive.bytes.length > maxBytes ||
    digest(archive.bytes) !== archive.sha256
  )
    throw Error("M9_ARCHIVE_CHANGED");
}
export async function writeOwnedArchive(
  call: DockerCommand,
  id: string,
  family: Family,
  archive: NativeArchive,
) {
  const path = archivePath(family);
  verifyNativeArchive(archive);
  await call(command(id, "umask 077; set -C; : > " + path), 5000);
  for (let offset = 0; offset < archive.bytes.length; offset += chunkSize) {
    await call(
      command(
        id,
        "test -f " +
          path +
          " && test ! -L " +
          path +
          " && base64 -d >> " +
          path,
      ),
      10000,
      archive.bytes.subarray(offset, offset + chunkSize).toString("base64"),
    );
  }
  const observed = await identity(call, id, family);
  if (
    observed.bytes !== archive.bytes.length ||
    observed.sha256 !== archive.sha256
  )
    throw Error("M9_ARCHIVE_CHANGED");
  return observed;
}
