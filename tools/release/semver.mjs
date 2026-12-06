// Exact MAJOR.MINOR.PATCH release versions, defined once for release and qualification tools.
const pattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

export function isReleaseVersion(value) {
  return typeof value === "string" && pattern.test(value);
}

export function compareReleaseVersions(left, right) {
  if (!isReleaseVersion(left) || !isReleaseVersion(right)) throw Error("RELEASE_VERSION_INVALID");
  const a = left.split(".").map(Number), b = right.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

/** An upgrade fixture is meaningful only from a strictly older published release. */
export function isUpgrade(fromVersion, toVersion) {
  return isReleaseVersion(fromVersion) && isReleaseVersion(toVersion) &&
    compareReleaseVersions(fromVersion, toVersion) < 0;
}
