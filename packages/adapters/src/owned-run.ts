import { rootGuard } from "./runtime-journal-store.js";

// Shared by the product entry points and direct runtime adapters. This is a
// process-local exclusion, not a claim of a cross-process filesystem lock.
const activeRoots = new Set<string>();

export async function withOwnedRun<T>(
  root: string,
  operation: () => Promise<T>,
): Promise<T> {
  const guard = await rootGuard(root);
  if (activeRoots.has(guard.selected)) throw Error("OWNED_RUN_BUSY");
  activeRoots.add(guard.selected);
  try {
    await guard.verify();
    return await operation();
  } finally {
    activeRoots.delete(guard.selected);
  }
}
