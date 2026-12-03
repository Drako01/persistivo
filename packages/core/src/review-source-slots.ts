export const maxReviewSources = 200;
export function dependencySourceIndex(findingCount: number, edgeIndex: number) {
  const index = findingCount + edgeIndex;
  return Number.isSafeInteger(index) && index >= 0 && index < maxReviewSources
    ? index
    : null;
}
