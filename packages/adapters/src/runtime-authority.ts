import { sha256 } from "../../core/src/rehearsal-contract.js";

type Guard = () => Promise<void>;
declare const sourceBrand: unique symbol;
declare const ownedBrand: unique symbol;
export type SourceReadOnly = { readonly [sourceBrand]: true };
export type OwnedDisposable = { readonly [ownedBrand]: true };
type Scope = { binding: string; verify: Guard };
const sources = new WeakMap<SourceReadOnly, Scope>();
const targets = new WeakMap<OwnedDisposable, Scope>();

// Tokens are process-local, opaque, non-serializable and never accepted from
// profiles, plans, imported evidence, CLI input or webviews.
export async function sourceReadOnly(binding: string, verify: Guard) {
  sha256(binding);
  await verify();
  const token = Object.freeze(Object.create(null)) as SourceReadOnly;
  sources.set(token, { binding, verify });
  return token;
}
export async function ownedDisposable(binding: string, verify: Guard) {
  sha256(binding);
  await verify();
  const token = Object.freeze(Object.create(null)) as OwnedDisposable;
  targets.set(token, { binding, verify });
  return token;
}
async function guarded<T>(
  scope: Scope | undefined,
  binding: string,
  action: () => Promise<T>,
) {
  if (!scope || scope.binding !== binding)
    throw Error("RUNTIME_AUTHORITY_MISMATCH");
  await scope.verify();
  return action();
}
export function readSource<T>(
  token: SourceReadOnly,
  binding: string,
  read: () => Promise<T>,
) {
  return guarded(sources.get(token), binding, read);
}
export function useOwned<T>(
  token: OwnedDisposable,
  binding: string,
  operation: () => Promise<T>,
) {
  return guarded(targets.get(token), binding, operation);
}
