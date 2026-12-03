import { exactContainerId } from "../../core/src/runtime-contract.js";
import type { OwnedTarget } from "../../core/src/docker-inspection.js";

/**
 * Internal lifecycle boundary shared by all server adapters.
 * The transport must be the trusted local Docker command and the plan must
 * already have been approved. Failure never retries creation.
 */
export async function provisionOwnedTarget(options: {
  imageId: string;
  nonce: string;
  intent: () => Promise<void>;
  current: () => Promise<void>;
  create: () => Promise<string>;
  observed: (target: OwnedTarget) => void;
  verify: (target: OwnedTarget) => Promise<void>;
  receipt: (target: OwnedTarget) => Promise<void>;
}) {
  await options.intent();
  await options.current();
  const id = exactContainerId((await options.create()).trim());
  const target = { id, imageId: options.imageId, nonce: options.nonce };
  // Preserve the exact observed ID in memory even if verification or receipt fails.
  options.observed(target);
  await options.verify(target);
  await options.receipt(target);
  return target;
}
