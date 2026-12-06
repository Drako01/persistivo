import test from "node:test";
import assert from "node:assert/strict";
import {
  compareReleaseVersions,
  isReleaseVersion,
  isUpgrade,
} from "../tools/release/semver.mjs";

test("release versions are exact MAJOR.MINOR.PATCH and compare numerically", () => {
  for (const ok of ["0.5.0", "1.0.0", "1.0.1", "10.20.30"])
    assert.equal(isReleaseVersion(ok), true);
  for (const bad of [
    "1.0",
    "01.0.0",
    "1.0.0-rc.1",
    " 1.0.0",
    "v1.0.0",
    1,
    null,
  ])
    assert.equal(isReleaseVersion(bad), false);
  assert.equal(compareReleaseVersions("1.0.10", "1.0.9"), 1);
  assert.equal(compareReleaseVersions("0.5.0", "1.0.0"), -1);
  assert.equal(compareReleaseVersions("1.0.1", "1.0.1"), 0);
  assert.throws(
    () => compareReleaseVersions("1.0", "1.0.0"),
    /RELEASE_VERSION_INVALID/,
  );
});

test("an upgrade fixture must come from a strictly older release", () => {
  assert.equal(isUpgrade("0.5.0", "1.0.0"), true);
  assert.equal(isUpgrade("1.0.0", "1.0.1"), true);
  assert.equal(isUpgrade("1.0.1", "1.0.1"), false);
  assert.equal(isUpgrade("1.1.0", "1.0.1"), false);
  assert.equal(isUpgrade("latest", "1.0.1"), false);
});
