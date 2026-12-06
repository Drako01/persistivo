import test from "node:test";
import assert from "node:assert/strict";
import { laneNames, matrixSteps } from "../tools/relational/docker-matrix.mjs";

const digests = {
  postgres: "sha256:" + "1".repeat(64),
  mysql: "sha256:" + "2".repeat(64),
  mariadb: "sha256:" + "3".repeat(64),
};

test("the Docker matrix keeps every M3/M4 step, grouped in per-engine lanes", () => {
  const steps = matrixSteps(digests);
  assert.equal(steps.filter((s) => s.milestone === "m3").length, 13);
  assert.equal(steps.filter((s) => s.milestone === "m4").length, 7);
  assert.deepEqual(
    [...new Set(steps.map((s) => s.lane))].sort(),
    [...laneNames].sort(),
  );
  // Each lane holds only its own engine's image.
  for (const [lane, digest] of [
    ["postgresql", digests.postgres],
    ["mysql", digests.mysql],
    ["mariadb", digests.mariadb],
  ])
    for (const step of steps.filter(
      (s) => s.lane === lane && s.args.length > 1,
    ))
      assert.ok(step.args.includes(digest), lane + " " + step.args.join(" "));
  assert.deepEqual(
    steps.filter((s) => s.lane === "sqlite").map((s) => s.args),
    [
      [
        "tools/relational/test-m4-abrupt-checkpoint.mjs",
        "sqlite",
        "native",
        "",
      ],
    ],
  );
  // Within a lane, M3 steps precede M4 steps, as in the original serial order.
  for (const lane of laneNames) {
    const order = steps.filter((s) => s.lane === lane).map((s) => s.milestone);
    assert.deepEqual(order, [...order].sort());
  }
  assert.throws(() => matrixSteps({ ...digests, mysql: "latest" }));
});
