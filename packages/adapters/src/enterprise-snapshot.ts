import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { normalizeCatalog } from "../../core/src/catalog.js";
import { importCatalogCapture } from "../../core/src/catalog-capture.js";
import { parseRelationalCatalog } from "../../core/src/relational-catalog.js";
import { bindMongoDocumentCapture } from "../../core/src/mongodb-capture-binding.js";
import { parseMongoMetadata } from "../../core/src/mongodb-metadata.js";
import { parseSqlServerCatalog } from "../../core/src/sqlserver-catalog.js";
import {
  parseEnterpriseSnapshot,
  parseEnterprisePortfolio,
} from "../../core/src/enterprise-intelligence.js";
import {
  catalogFinding,
  enterpriseRule,
  type EnterpriseFinding,
  type EnterpriseRule,
} from "../../core/src/enterprise-findings.js";
import { dependencyCycles } from "../../core/src/dependency-cycles.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { localPath } from "./local-path.js";

const digest = (v: unknown) => hash(JSON.stringify(v));
export function projectEnterpriseCatalog(
  input: unknown,
  projectSha256: string,
  environment: string,
  capturedAt: string,
): ReturnType<typeof parseEnterpriseSnapshot> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("ENTERPRISE_CATALOG");
  const r = input as Record<string, unknown>;
  if (r.kind === "m9-source-capture") {
    const optional = Object.hasOwn(r, "documentAnalysis")
      ? ["documentAnalysis"]
      : [];
    const wrapped = exactRecord(input, [
      "kind",
      "engine",
      "version",
      "profileSha256",
      "snapshot",
      "readOnlyVerified",
      "tls",
      "coverage",
      "release",
      "executable",
      ...optional,
    ]);
    sha256(wrapped.profileSha256);
    if (
      wrapped.readOnlyVerified !== true ||
      wrapped.executable !== false ||
      wrapped.release !== "INCONCLUSIVE" ||
      wrapped.coverage !== "partial" ||
      wrapped.tls !==
        (wrapped.engine === "mongodb"
          ? "ca-ip-validation"
          : "strict-exact-certificate-ip-pin")
    )
      throw Error("ENTERPRISE_CAPTURE");
    if (
      !wrapped.snapshot ||
      typeof wrapped.snapshot !== "object" ||
      Array.isArray(wrapped.snapshot) ||
      ![
        "mongodb-metadata-projection",
        "sqlserver-metadata-projection",
      ].includes(String((wrapped.snapshot as Record<string, unknown>).kind))
    )
      throw Error("ENTERPRISE_CAPTURE");
    const projected = projectEnterpriseCatalog(
      wrapped.snapshot,
      projectSha256,
      environment,
      capturedAt,
    );
    if (
      projected.engine !== wrapped.engine ||
      projected.version !== wrapped.version ||
      !["mongodb", "sqlserver"].includes(projected.engine)
    )
      throw Error("ENTERPRISE_CAPTURE");
    if (optional.length) {
      if (projected.engine !== "mongodb") throw Error("ENTERPRISE_CAPTURE");
      const { document } = bindMongoDocumentCapture(
        wrapped.snapshot,
        wrapped.documentAnalysis,
      );
      const findings: EnterpriseFinding[] = [...projected.findings];
      for (const c of document.collections) {
        const codes = new Set(c.findings);
        if (c.validationAction === "warn" || c.validationLevel === "off")
          codes.add("VALIDATION_NOT_ENFORCED");
        if (c.validationLevel === "moderate") codes.add("VALIDATION_PARTIAL");
        if (c.indexes.some((i) => i.ttlSeconds !== null))
          codes.add("TTL_DELETION_POLICY");
        if (
          c.validator === "partial" ||
          c.validationLevel === "unknown" ||
          c.validationAction === "unknown"
        )
          codes.add("UNSUPPORTED_METADATA");
        for (const code of codes)
          findings.push(
            catalogFinding(
              projected.scopeSha256,
              c.identitySha256,
              enterpriseRule(code),
            ),
          );
      }
      return parseEnterpriseSnapshot({ ...projected, findings });
    }
    return projected;
  }
  let engine: string,
    version: string,
    scopeSha256: string,
    objects: {
      identitySha256: string;
      definitionSha256: string;
      dependencies: readonly string[];
    }[];
  const findings: EnterpriseFinding[] = [];
  const add = (object: string, rule: EnterpriseRule) => {
    if (findings.length >= 256) throw Error("ENTERPRISE_FINDING_LIMIT");
    findings.push(catalogFinding(scopeSha256, object, rule));
  };
  if (r.kind === "mongodb-metadata-projection") {
    const s = parseMongoMetadata(input);
    engine = "mongodb";
    version = s.version;
    scopeSha256 = s.scopeSha256;
    objects = s.collections.map((c) => ({
      identitySha256: c.identitySha256,
      definitionSha256: digest([c.validatorSha256, c.optionsSha256, c.indexes]),
      dependencies: [],
    }));
  } else if (r.kind === "sqlserver-metadata-projection") {
    const s = parseSqlServerCatalog(input);
    engine = "sqlserver";
    version = s.version;
    scopeSha256 = s.scopeSha256;
    objects = s.objects.map((o) => ({
      identitySha256: o.identitySha256,
      definitionSha256: o.definitionSha256,
      dependencies: o.dependencies,
      ...(o.components ? { componentSha256: digest(o.components) } : {}),
    }));
    for (const object of s.objects)
      for (const code of object.riskCodes ?? [])
        add(object.identitySha256, code);
  } else if (["mysql", "mariadb", "sqlite"].includes(String(r.family))) {
    const s = parseRelationalCatalog(input);
    engine = s.family;
    version = s.version;
    scopeSha256 = s.scopeSha256;
    objects = s.objects.map((o) => ({
      identitySha256: o.key,
      definitionSha256: digest([o.digest, o.components ?? null]),
      dependencies: o.dependencies,
    }));
  } else {
    const normalized =
      r.engine !== undefined
        ? exactRecord(input, [
            "schemaVersion",
            "engine",
            "scope",
            "provenance",
            "completeness",
            "omissions",
            "tables",
            ...(Object.hasOwn(r, "sourceSha256") ? ["sourceSha256"] : []),
          ])
        : null;
    const pg = normalized
      ? exactRecord(normalized.engine, ["family", "version"])
      : null;
    if (
      normalized &&
      (normalized.schemaVersion !== 1 ||
        normalized.provenance !== "declared-metadata" ||
        normalized.completeness !== "partial" ||
        pg?.family !== "postgresql")
    )
      throw Error("ENTERPRISE_CAPTURE");
    const s =
      r.kind === "postgresql-catalog-capture"
        ? importCatalogCapture(input).snapshot
        : normalizeCatalog(
            normalized
              ? {
                  version: pg?.version,
                  scope: normalized.scope,
                  tables: normalized.tables,
                  ...(Object.hasOwn(normalized, "sourceSha256")
                    ? { sourceSha256: normalized.sourceSha256 }
                    : {}),
                }
              : input,
          );
    engine = "postgresql";
    version = s.engine.version;
    scopeSha256 = digest(s.scope);
    objects = s.tables.map((t) => ({
      identitySha256: digest([t.namespace, t.name]),
      definitionSha256: digest(t),
      dependencies: [
        ...new Set(
          t.constraints.flatMap((c) =>
            c.references
              ? [digest([c.references.namespace, c.references.table])]
              : [],
          ),
        ),
      ].sort(),
    }));
    for (const t of s.tables) {
      const object = digest([t.namespace, t.name]);
      if (t.constraints.some((c) => !c.validated))
        add(object, "CONSTRAINT_UNVALIDATED");
      if (
        t.indexes.some((i) => !i.valid || i.ready === false || i.live === false)
      )
        add(object, "INDEX_NOT_READY");
    }
  }
  const identities = new Set(objects.map((o) => o.identitySha256));
  const forward = new Map([...identities].map((id) => [id, [] as string[]]));
  const reverse = new Map([...identities].map((id) => [id, [] as string[]]));
  for (const object of objects) {
    if (object.dependencies.some((d) => !identities.has(d)))
      add(object.identitySha256, "DEPENDENCY_OUTSIDE_SCOPE");
    for (const dependency of object.dependencies) {
      if (!identities.has(dependency)) continue;
      forward.get(object.identitySha256)!.push(dependency);
      reverse.get(dependency)!.push(object.identitySha256);
    }
  }
  const { cyclic } = dependencyCycles([...identities], forward, reverse);
  for (const id of cyclic) add(id, "DEPENDENCY_CYCLE");
  // Imported catalogs are always incomplete and cannot establish absence or authenticity.
  return parseEnterpriseSnapshot({
    schemaVersion: 1,
    kind: "persistivo-enterprise-snapshot",
    projectSha256,
    scopeSha256,
    engine,
    version,
    environment,
    capturedAt,
    coverage: "partial",
    objects,
    findings,
  });
}

export async function previewEnterprisePortfolio(
  root: string,
  selection: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENTERPRISE_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, selection, 16384);
  const config = exactRecord(raw.value, ["schemaVersion", "kind", "sources"]);
  if (
    config.schemaVersion !== 1 ||
    config.kind !== "persistivo-enterprise-selection" ||
    !Array.isArray(config.sources) ||
    !config.sources.length ||
    config.sources.length > 40
  )
    throw Error("ENTERPRISE_SELECTION");
  const sources = config.sources.map((s) => {
    const row = exactRecord(s, [
      "file",
      "projectSha256",
      "environment",
      "capturedAt",
    ]);
    if (
      typeof row.file !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}\.json$/.test(row.file) ||
      row.file === selection ||
      typeof row.projectSha256 !== "string" ||
      typeof row.environment !== "string" ||
      typeof row.capturedAt !== "string"
    )
      throw Error("ENTERPRISE_SELECTION_ROW");
    return {
      file: row.file,
      projectSha256: row.projectSha256,
      environment: row.environment,
      capturedAt: row.capturedAt,
    };
  });
  if (new Set(sources.map((s) => s.file)).size !== sources.length)
    throw Error("ENTERPRISE_SELECTION_DUPLICATE");
  const inputs: { file: string; sha256: string }[] = [],
    snapshots = [];
  let total = raw.bytes.length;
  for (const source of sources) {
    await guard.verify();
    const a = await readLocalJson(guard.selected, source.file, 1024 * 1024);
    total += a.bytes.length;
    if (total > 5 * 1024 * 1024) throw Error("ENTERPRISE_INPUT_LIMIT");
    inputs.push({ file: source.file, sha256: hash(a.bytes) });
    snapshots.push(
      projectEnterpriseCatalog(
        a.value,
        source.projectSha256,
        source.environment,
        source.capturedAt,
      ),
    );
  }
  const ids = snapshots.map((s) =>
    JSON.stringify([
      s.projectSha256,
      s.scopeSha256,
      s.engine,
      s.version,
      s.environment,
      s.capturedAt,
    ]),
  );
  if (new Set(ids).size !== ids.length) throw Error("ENTERPRISE_DUPLICATE");
  await guard.verify();
  if (
    !(await readLocalJson(guard.selected, selection, 16384)).bytes.equals(
      raw.bytes,
    )
  )
    throw Error("ENTERPRISE_INPUT_CHANGED");
  for (const input of inputs) {
    await guard.verify();
    if (
      hash(
        (await readLocalJson(guard.selected, input.file, 1024 * 1024)).bytes,
      ) !== input.sha256
    )
      throw Error("ENTERPRISE_INPUT_CHANGED");
  }
  await guard.verify();
  const portfolio = parseEnterprisePortfolio({
    schemaVersion: 1,
    kind: "persistivo-enterprise-portfolio",
    snapshots,
  });
  if (Buffer.byteLength(JSON.stringify(portfolio) + "\n") > 1024 * 1024)
    throw Error("ENTERPRISE_OUTPUT_LIMIT");
  const selectionSha256 = hash(raw.bytes);
  const sourceSetSha256 = digest(inputs);
  const approvalSha256 = digest({
    action: "create-enterprise-portfolio",
    projectSha256: hash(guard.selected),
    workspaceSha256: guard.identitySha256,
    selectionSha256,
    sourceSetSha256,
    portfolio,
  });
  return {
    kind: "enterprise-portfolio-preview",
    portfolio,
    selectionSha256,
    sourceSetSha256,
    approvalSha256,
    release: "INCONCLUSIVE",
    executable: false,
  };
}
export async function prepareEnterprisePortfolio(
  root: string,
  selection: string,
) {
  return (await previewEnterprisePortfolio(root, selection)).portfolio;
}
export async function publishEnterprisePortfolio(
  root: string,
  selection: string,
  approval: unknown,
  current: () => boolean = () => true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENTERPRISE_ROOT_MISMATCH");
  const approved = sha256(approval);
  if (!current()) throw Error("ENTERPRISE_PORTFOLIO_CANCELLED");
  const preview = await previewEnterprisePortfolio(
    guard.selected,
    selection,
    guard,
  );
  if (preview.approvalSha256 !== approved)
    throw Error("ENTERPRISE_PORTFOLIO_APPROVAL_STALE");
  if (!current()) throw Error("ENTERPRISE_PORTFOLIO_CANCELLED");
  await guard.verify();
  const { saveNewReviewedConfiguration } = await import(
    "./engine-config-publication.js"
  );
  const verifyInputs = async () => {
    if (
      (await previewEnterprisePortfolio(guard.selected, selection, guard))
        .approvalSha256 !== approved
    )
      throw Error("ENTERPRISE_PORTFOLIO_APPROVAL_STALE");
  };
  return saveNewReviewedConfiguration(
    guard.selected,
    "enterprise-portfolio.json",
    preview.portfolio,
    current,
    guard,
    verifyInputs,
  );
}
