import { consumerPins } from "../tools/validation/consumer-pins.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  inspectValidationLog,
  prepareAcceptance,
} from "../tools/release/prepare-v1-acceptance.mjs";

const sourceSha = "a".repeat(40);
const priorSha256 = "b".repeat(64);
const pending = {
  schemaVersion: 1,
  version: "1.0.0",
  status: "pending",
  minimumEditor: "1.147.0",
  screenshots: ["a.jpg", "b.jpg"],
};
function log(platform) {
  const lines = ["VERSION=1.0.0", "SOURCE_SHA=" + sourceSha];
  if (platform === "contracts") {
    for (const consumer of [
      "probato-pr",
      "noditrivo",
      "orquestivo",
      "contractivo",
      "vivativo",
    ])
      lines.push(
        JSON.stringify({
          consumer,
          sourceSha: consumerPins[consumer],
          contract: "native-v1",
          result: "PASS",
        }),
      );
    lines.push(
      JSON.stringify({
        consumer: "vinculivo",
        sourceSha: consumerPins.vinculivo,
        contract: "vinculivo-evidence-v1",
        result: "PASS",
      }),
    );
    lines.push(
      JSON.stringify({
        consumer: "armotusitio-ide-harness",
        sourceSha: consumerPins["armotusitio-ide-harness"],
        runner: "native-python",
        mcp: "PASS",
        gate: "PASS",
        providerInvocation: false,
      }),
      "V1_NATIVE_CONTRACTS=PASS",
      "V1_RELEASE_AUTHORIZED=NO",
    );
  } else {
    const artifactSha256 = (platform === "windows" ? "c" : "d").repeat(64);
    lines.push(
      "V1_LOCAL_VSIX_RECEIPT=" +
        JSON.stringify({
          artifact: "persistivo-1.0.0.vsix",
          sha256: artifactSha256,
          version: "1.0.0",
          sourceSha,
        }),
      "V1_LOCAL_VSIX_SHA256=" + artifactSha256,
      "SQLITE_REAL=PASS",
      "PRIOR_VSIX_SHA256=" + priorSha256,
      "V1_INSTALLED_UPGRADE=PASS",
      "V1_OFFLINE_QUALITY=PASS SOURCE_SHA=" + sourceSha,
      "V1_" + platform.toUpperCase() + "_ACCEPTANCE=NOT_RUN",
    );
    if (platform === "wsl")
      lines.push(
        "LOCAL_DOCKER=PASS",
        "M3_DOCKER_MATRIX=PASS SOURCE_SHA=" + sourceSha,
        "M4_DOCKER_MATRIX=PASS SOURCE_SHA=" + sourceSha,
        "M5_SERVER_MATRIX=PASS SOURCE_SHA=" + sourceSha,
        "MYSQL_TLS=PASS",
        "MARIADB_TLS=PASS",
        "M9_MONGO_STANDALONE_FIXTURE=PASS",
        "M9_MONGO_INDEPENDENT_RESTORE=PASS",
        "M9_MONGO_SINGLE_NODE_REPLICA=PASS",
        "M9_SQLSERVER_DEVELOPER_FIXTURE=PASS",
        "M9_SQLSERVER_INDEPENDENT_RESTORE=PASS",
        "M9_MONGO_CRASH_RECOVERY=PASS",
        "M9_SQLSERVER_CRASH_RECOVERY=PASS",
        "M9_MONGODB_TLS_SOURCE_REAL=PASS",
        "M9_SQLSERVER_TLS_SOURCE_REAL=PASS",
      );
    lines.push("V1_" + platform.toUpperCase() + "_IMPLEMENTED_SCOPE=PASS");
  }
  return Buffer.from(
    [
      ...lines,
      "EXIT_CODE=0",
      "LAST_STAGE=RESULTADO",
      "FINAL_SOURCE_SHA=" + sourceSha,
      "FINISHED_AT=2026-12-04T00:00:00Z",
    ].join("\n"),
  );
}
test("stable acceptance requires all three exact logs and explicit human decisions", () => {
  const logs = Object.fromEntries(
    ["windows", "wsl", "contracts"].map((p) => [p, log(p)]),
  );
  const input = {
    pending,
    sourceSha,
    priorSha256,
    logs,
    ownerAcceptance: true,
    operatorAcceptance: true,
    visualAcceptance: true,
  };
  assert.equal(prepareAcceptance(input).v1.localReports.length, 3);
  assert.equal(prepareAcceptance(input).v1.priorVsixSha256, priorSha256);
  assert.throws(
    () => prepareAcceptance({ ...input, visualAcceptance: false }),
    /explicit human acceptance/,
  );
  for (const [platform, marker] of [
    ["windows", "V1_INSTALLED_UPGRADE=PASS"],
    ["wsl", "M9_MONGO_SINGLE_NODE_REPLICA=PASS"],
    ["contracts", "V1_NATIVE_CONTRACTS=PASS"],
  ]) {
    const broken = Buffer.from(logs[platform].toString().replace(marker, ""));
    assert.throws(() =>
      prepareAcceptance({ ...input, logs: { ...logs, [platform]: broken } }),
    );
  }
  assert.throws(() =>
    inspectValidationLog(
      Buffer.from(
        logs.windows.toString().replace("EXIT_CODE=0", "EXIT_CODE=1"),
      ),
      "windows",
      sourceSha,
      priorSha256,
    ),
  );
  assert.throws(() =>
    inspectValidationLog(logs.windows, "windows", "c".repeat(40), priorSha256),
  );
  assert.throws(() =>
    inspectValidationLog(logs.windows, "windows", sourceSha, "c".repeat(64)),
  );
});

test("the WSL runner's OS banner never collides with the unique VERSION marker", async () => {
  const { readFile } = await import("node:fs/promises");
  const runner = await readFile(
    new URL("../tools/validation/validate-v1-wsl.sh", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(runner, /^\s*cat \/etc\/os-release/m);
  const withBanner = (banner) =>
    Buffer.from(banner + "\n" + log("wsl").toString());
  assert.equal(
    inspectValidationLog(
      withBanner('OS_RELEASE_VERSION="26.04 (Resolute Raccoon)"'),
      "wsl",
      sourceSha,
      priorSha256,
    ).result,
    "PASS",
  );
  assert.throws(
    () =>
      inspectValidationLog(
        withBanner('VERSION="26.04 (Resolute Raccoon)"'),
        "wsl",
        sourceSha,
        priorSha256,
      ),
    /log markers wsl/,
  );
});

test("qualification refuses unpinned consumers and missing TLS source evidence", () => {
  const changed = Buffer.from(
    log("contracts")
      .toString()
      .replace(consumerPins["probato-pr"], "f".repeat(40)),
  );
  assert.throws(
    () => inspectValidationLog(changed, "contracts", sourceSha, priorSha256),
    /consumer probato-pr/,
  );
  const missing = Buffer.from(
    log("wsl").toString().replace("M9_MONGODB_TLS_SOURCE_REAL=PASS", ""),
  );
  assert.throws(
    () => inspectValidationLog(missing, "wsl", sourceSha, priorSha256),
    /engine coverage/,
  );
});

test("stable acceptance rejects missing or mismatched offline and relational matrix markers", () => {
  for (const marker of [
    "LOCAL_DOCKER=PASS",
    "M3_DOCKER_MATRIX=PASS SOURCE_SHA=" + sourceSha,
    "M4_DOCKER_MATRIX=PASS SOURCE_SHA=" + sourceSha,
    "M5_SERVER_MATRIX=PASS SOURCE_SHA=" + sourceSha,
  ]) {
    assert.throws(
      () =>
        inspectValidationLog(
          Buffer.from(log("wsl").toString().replace(marker, "")),
          "wsl",
          sourceSha,
          priorSha256,
        ),
      /engine coverage/,
    );
  }
  for (const platform of ["windows", "wsl"]) {
    assert.throws(
      () =>
        inspectValidationLog(
          Buffer.from(
            log(platform)
              .toString()
              .replace("V1_OFFLINE_QUALITY=PASS SOURCE_SHA=" + sourceSha, ""),
          ),
          platform,
          sourceSha,
          priorSha256,
        ),
      /upgrade or runtime/,
    );
  }
});

test("qualification requires native crash recovery for both M9 engines", () => {
  for (const marker of [
    "M9_MONGO_CRASH_RECOVERY=PASS",
    "M9_SQLSERVER_CRASH_RECOVERY=PASS",
  ]) {
    assert.throws(
      () =>
        inspectValidationLog(
          Buffer.from(log("wsl").toString().replace(marker, "")),
          "wsl",
          sourceSha,
          priorSha256,
        ),
      /engine coverage/,
    );
  }
});

test("acceptance requires exact local VSIX binding and rejects contradictory stage outcomes", () => {
  const good = log("windows").toString();
  const sha = "c".repeat(64);
  assert.throws(
    () =>
      inspectValidationLog(
        Buffer.from(good.replace("V1_LOCAL_VSIX_SHA256=" + sha, "")),
        "windows",
        sourceSha,
        priorSha256,
      ),
    /local VSIX/,
  );
  assert.throws(
    () =>
      inspectValidationLog(
        Buffer.from(
          good.replace(
            '"sha256":"' + sha + '"',
            '"sha256":"' + "e".repeat(64) + '"',
          ),
        ),
        "windows",
        sourceSha,
        priorSha256,
      ),
    /local VSIX binding/,
  );
  const contradictory = good.replace(
    "SQLITE_REAL=PASS",
    "SQLITE_REAL=FAIL\nSQLITE_REAL=PASS",
  );
  assert.throws(
    () =>
      inspectValidationLog(
        Buffer.from(contradictory),
        "windows",
        sourceSha,
        priorSha256,
      ),
    /contradictory markers/,
  );
});

test("qualification requires a unique explicitly labelled verified artifact receipt", () => {
  const good = log("windows").toString();
  const receipt = good
    .split("\n")
    .find((line) => line.startsWith("V1_LOCAL_VSIX_RECEIPT="));
  assert.ok(receipt);
  for (const replacement of [
    receipt.replace("V1_LOCAL_VSIX_RECEIPT=", ""),
    receipt + "\n" + receipt,
    receipt + "\n" + receipt.replace("c".repeat(64), "e".repeat(64)),
    "V1_LOCAL_VSIX_RECEIPT={invalid",
  ]) {
    assert.throws(
      () =>
        inspectValidationLog(
          Buffer.from(good.replace(receipt, replacement)),
          "windows",
          sourceSha,
          priorSha256,
        ),
      /local VSIX binding/,
    );
  }
});
