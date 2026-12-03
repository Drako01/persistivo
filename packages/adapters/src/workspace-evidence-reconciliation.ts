type Snapshot = {
  artifactSha256: string;
  schemaSha256: string | null;
  dataSha256: string | null;
  complete: boolean;
};
type Review = {
  parentMatched: boolean;
  parentClean: boolean;
  claimedResult: string;
  rehearsalSnapshots: {
    completeness: string;
    beforeSha256: string;
    afterSha256: string;
    beforeSchemaSha256: string | null;
    afterSchemaSha256: string | null;
    beforeDataSha256: string | null;
    afterDataSha256: string | null;
    comparable: boolean;
  } | null;
};
type Observation = {
  ownedBefore: Snapshot | null;
  ownedAfter: Snapshot | null;
};
export function reconcileWorkspaceObservations(
  observed: readonly Observation[],
  reviews: readonly (Review | null)[],
) {
  if (!observed.length || observed.length !== reviews.length) return false;
  let previous: Snapshot | null = null;
  for (const [i, stage] of observed.entries()) {
    const review = reviews[i],
      before = stage.ownedBefore,
      after = stage.ownedAfter;
    const s = review?.rehearsalSnapshots;
    if (
      !review?.parentMatched ||
      !review.parentClean ||
      review.claimedResult !== "PASS" ||
      !before?.complete ||
      !after?.complete ||
      !before.schemaSha256 ||
      !after.schemaSha256 ||
      !before.dataSha256 ||
      !after.dataSha256 ||
      !s?.comparable ||
      s.completeness !== "SUPPORTED_SUBSET" ||
      before.artifactSha256 !== s.beforeSha256 ||
      after.artifactSha256 !== s.afterSha256 ||
      before.schemaSha256 !== s.beforeSchemaSha256 ||
      after.schemaSha256 !== s.afterSchemaSha256 ||
      before.dataSha256 !== s.beforeDataSha256 ||
      after.dataSha256 !== s.afterDataSha256 ||
      (previous &&
        (previous.schemaSha256 !== before.schemaSha256 ||
          previous.dataSha256 !== before.dataSha256))
    )
      return false;
    previous = after;
  }
  return true;
}
