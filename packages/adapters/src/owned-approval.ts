import { createHash } from "node:crypto";
import type { Approve, Review } from "./runtime-qualification.js";

const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

// The caller supplies the existing authority/identity revalidation. A review
// is single-use even on rejection, and execution binds the provisioning review.
export function ownedApproval(
  runId: string,
  expiresAt: number,
  approve: Approve,
  active: () => Promise<void>,
  now = Date.now,
) {
  let phase: "provision" | "execute" | "closed" = "provision";
  let provisionSha256: string | null = null;
  let busy = false;
  return async (requested: Review["phase"], input: unknown) => {
    if (busy || phase !== requested || now() >= expiresAt)
      throw Error("OWNED_APPROVAL_STALE");
    busy = true;
    try {
      await active();
      if (now() >= expiresAt) throw Error("OWNED_APPROVAL_STALE");
      const details = {
        ...(structuredClone(input) as Record<string, unknown>),
        runId,
        phase: requested,
        expiresAt,
        provisionSha256,
      };
      const digest = hash(details);
      const accepted = await approve({
        phase: requested,
        digest,
        details,
        expiresAt,
      });
      if (!accepted) throw Error("OWNED_APPROVAL_DENIED");
      if (hash(details) !== digest || now() >= expiresAt)
        throw Error("OWNED_APPROVAL_STALE");
      await active();
      if (now() >= expiresAt) throw Error("OWNED_APPROVAL_STALE");
      if (requested === "provision") {
        provisionSha256 = digest;
        phase = "execute";
      } else phase = "closed";
      return digest;
    } catch (error) {
      phase = "closed";
      throw error;
    } finally {
      busy = false;
    }
  };
}
