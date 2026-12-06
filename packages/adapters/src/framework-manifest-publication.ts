import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
import { previewFrameworkSelection } from "./m6-framework-selection.js";
import { inspectLiquibaseText } from "./liquibase-text.js";
import { localPath } from "./local-path.js";

export type FrameworkManifestSelection =
  | { kind: "sql-export"; file: string }
  | { kind: "liquibase"; file: string; version: string; engine: string };

export async function previewFrameworkManifest(
  root: string,
  selection: FrameworkManifestSelection,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  const report =
    selection.kind === "sql-export"
      ? await previewFrameworkSelection(root, selection.file, guard)
      : await inspectLiquibaseText(
          root,
          selection.file,
          selection.version,
          selection.engine,
          guard,
        );
  await guard.verify();
  const approvalSha256 = hash(
    JSON.stringify({
      action: "create-framework-manifest",
      workspaceSha256: guard.identitySha256,
      selection,
      report,
    }),
  );
  const outputFile =
    report.manifest.kind === "framework-phase-selection"
      ? ("framework-phases.json" as const)
      : ("framework.json" as const);
  return { ...report, outputFile, approvalSha256 };
}

export async function publishFrameworkManifest(
  root: string,
  selection: FrameworkManifestSelection,
  approval: string,
  current: () => boolean = () => true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (!current()) throw Error("ENGINE_CONFIG_CANCELLED");
  if (!/^[a-f0-9]{64}$/.test(approval))
    throw Error("FRAMEWORK_MANIFEST_APPROVAL");
  const preview = await previewFrameworkManifest(root, selection, guard);
  if (preview.approvalSha256 !== approval)
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  const verifyInputs = async () => {
    if (!current()) throw Error("ENGINE_CONFIG_CANCELLED");
    if (
      (await previewFrameworkManifest(root, selection, guard))
        .approvalSha256 !== approval
    )
      throw Error("FRAMEWORK_SELECTION_CHANGED");
  };
  const { saveNewReviewedConfiguration } = await import(
    "./engine-config-publication.js"
  );
  return saveNewReviewedConfiguration(
    guard.selected,
    preview.outputFile,
    preview.manifest,
    current,
    guard,
    verifyInputs,
  );
}
