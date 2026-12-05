import { exactRecord, boundedInteger, sha256 } from "./rehearsal-contract.js";
import {
  enterpriseSeverities as severities,
  parseEnterpriseFinding,
  findingRemediation,
} from "./enterprise-findings.js";

const families = [
  "postgresql",
  "mysql",
  "mariadb",
  "sqlite",
  "sqlserver",
  "mongodb",
] as const;
const environments = ["development", "staging", "production"] as const;
function choose<T extends string>(value: unknown, options: readonly T[]): T {
  if (typeof value !== "string" || !options.includes(value as T))
    throw Error("ENTERPRISE_ENUM");
  return value as T;
}
function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max)
    throw Error("ENTERPRISE_LIMIT");
  return value;
}
function unique<T>(values: T[], key: (v: T) => string): T[] {
  if (new Set(values.map(key)).size !== values.length)
    throw Error("ENTERPRISE_DUPLICATE");
  return values.sort((a, b) => key(a).localeCompare(key(b)));
}
function timestamp(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  )
    throw Error("ENTERPRISE_TIME");
  return value;
}
export function parseOrganizationPolicy(value: unknown) {
  const p = exactRecord(value, [
    "schemaVersion",
    "kind",
    "policySha256",
    "maxCritical",
    "maxHigh",
    "maxDrift",
    "requireComplete",
  ]);
  if (
    p.schemaVersion !== 1 ||
    p.kind !== "persistivo-organization-policy" ||
    typeof p.requireComplete !== "boolean"
  )
    throw Error("ENTERPRISE_POLICY");
  return {
    schemaVersion: 1 as const,
    kind: "persistivo-organization-policy" as const,
    policySha256: sha256(p.policySha256),
    maxCritical: boundedInteger(p.maxCritical, 0, 10000),
    maxHigh: boundedInteger(p.maxHigh, 0, 10000),
    maxDrift: boundedInteger(p.maxDrift, 0, 10000),
    requireComplete: p.requireComplete,
  };
}
export function parseEnterpriseSnapshot(value: unknown) {
  const s = exactRecord(value, [
    "schemaVersion",
    "kind",
    "projectSha256",
    "scopeSha256",
    "engine",
    "version",
    "environment",
    "capturedAt",
    "coverage",
    "objects",
    "findings",
  ]);
  if (
    s.schemaVersion !== 1 ||
    s.kind !== "persistivo-enterprise-snapshot" ||
    typeof s.version !== "string" ||
    !/^\d{1,3}(?:\.\d{1,6}){0,3}$/.test(s.version)
  )
    throw Error("ENTERPRISE_SNAPSHOT");
  const scopeSha256 = sha256(s.scopeSha256);
  const objects = unique(
    array(s.objects, 1000).map((value) => {
      const o = exactRecord(value, [
        "identitySha256",
        "definitionSha256",
        "dependencies",
        ...(
          value && typeof value === "object" &&
          Object.hasOwn(value, "componentSha256")
            ? ["componentSha256"]
            : []
        ),
      ]);
      return {
        identitySha256: sha256(o.identitySha256),
        definitionSha256: sha256(o.definitionSha256),
        dependencies: unique(array(o.dependencies, 100).map(sha256), (v) => v),
        ...(Object.hasOwn(o, "componentSha256")
          ? { componentSha256: sha256(o.componentSha256) }
          : {}),
      };
    }),
    (v) => v.identitySha256,
  );
  const ids = new Set(objects.map((o) => o.identitySha256));
  return {
    schemaVersion: 1 as const,
    kind: "persistivo-enterprise-snapshot" as const,
    projectSha256: sha256(s.projectSha256),
    scopeSha256,
    engine: choose(s.engine, families),
    version: s.version,
    environment: choose(s.environment, environments),
    capturedAt: timestamp(s.capturedAt),
    coverage: choose(s.coverage, ["partial", "declared-complete"] as const),
    objects,
    findings: unique(
      array(s.findings, 256).map((value) =>
        parseEnterpriseFinding(value, scopeSha256, ids),
      ),
      (v) => v.identitySha256,
    ),
  };
}
type Snapshot = ReturnType<typeof parseEnterpriseSnapshot>;

function unresolvedEdges(snapshot: Snapshot) {
  const identities = new Set(snapshot.objects.map((o) => o.identitySha256));
  return snapshot.objects.flatMap((object) =>
    object.dependencies
      .filter((id) => !identities.has(id))
      .map((dependencySha256) => ({
        objectSha256: object.identitySha256,
        dependencySha256,
      })),
  );
}

export function compareEnterpriseSnapshots(before: unknown, after: unknown) {
  const a = parseEnterpriseSnapshot(before),
    b = parseEnterpriseSnapshot(after);
  if (
    a.projectSha256 !== b.projectSha256 ||
    a.scopeSha256 !== b.scopeSha256 ||
    a.engine !== b.engine ||
    a.version !== b.version
  )
    throw Error("ENTERPRISE_SCOPE_MISMATCH");
  if (a.environment === b.environment && a.capturedAt >= b.capturedAt)
    throw Error("ENTERPRISE_TIME_ORDER");
  const beforeComplete = a.coverage === "declared-complete";
  const afterComplete = b.coverage === "declared-complete";
  const inventoryComplete = beforeComplete && afterComplete;
  const left = new Map(a.objects.map((o) => [o.identitySha256, o])),
    right = new Map(b.objects.map((o) => [o.identitySha256, o]));
  const changes = [...new Set([...left.keys(), ...right.keys()])]
    .sort()
    .flatMap((id) => {
      const x = left.get(id),
        y = right.get(id);
      if (!x)
        return [
          { identitySha256: id, kind: beforeComplete ? "added" : "unknown" },
        ];
      if (!y)
        return [
          { identitySha256: id, kind: afterComplete ? "removed" : "unknown" },
        ];
      const components = [
        ...(x.definitionSha256 !== y.definitionSha256 ? ["definition"] : []),
        ...(JSON.stringify(x.dependencies) !== JSON.stringify(y.dependencies)
          ? ["dependencies"]
          : []),
        ...(x.componentSha256 !== undefined &&
          y.componentSha256 !== undefined &&
          x.componentSha256 !== y.componentSha256
          ? ["component-metadata"]
          : []),
      ];
      return components.length
        ? [{ identitySha256: id, kind: "changed", components }]
        : [];
    });
  const unknownComponentCoverage = a.objects.flatMap((old) => {
    const current = right.get(old.identitySha256);
    return current &&
      (old.componentSha256 === undefined) !==
        (current.componentSha256 === undefined)
      ? [old.identitySha256]
      : [];
  });
  // A missing finding in a partial observation does not prove novelty or
  // resolution. A directly observed severity transition remains comparable.
  const oldFindings = new Map(a.findings.map((f) => [f.identitySha256, f]));
  const nextFindings = new Map(b.findings.map((f) => [f.identitySha256, f]));
  const findingChanges = [
    ...new Set([...oldFindings.keys(), ...nextFindings.keys()]),
  ]
    .sort()
    .map((identitySha256) => {
      const previous = oldFindings.get(identitySha256),
        next = nextFindings.get(identitySha256);
      const before = previous?.severity ?? null;
      const after = next?.severity ?? null;
      const change =
        before === null
          ? beforeComplete
            ? "introduced"
            : "unknown"
          : after === null
            ? afterComplete
              ? "resolved"
              : "unknown"
            : severities.indexOf(after) < severities.indexOf(before)
              ? "escalated"
              : severities.indexOf(after) > severities.indexOf(before)
                ? "reduced"
                : "unchanged";
      const detail = next?.rule ? next : previous?.rule ? previous : null;
      return {
        identitySha256,
        before,
        after,
        change,
        ...(detail
          ? { rule: detail.rule, objectSha256: detail.objectSha256 }
          : {}),
      };
    });
  const changesByFinding = new Map(
    findingChanges.map((c) => [c.identitySha256, c.change]),
  );
  const regressions = b.findings.filter((f) =>
    ["introduced", "escalated"].includes(
      changesByFinding.get(f.identitySha256) ?? "",
    ),
  );
  const resolutions = a.findings.filter((f) =>
    ["resolved", "reduced"].includes(
      changesByFinding.get(f.identitySha256) ?? "",
    ),
  );
  const findingActions = b.findings
    .filter((f) =>
      ["introduced", "escalated", "unknown"].includes(
        changesByFinding.get(f.identitySha256) ?? "",
      ),
    )
    .map(findingRemediation);
  const unknownFindings = findingChanges
    .filter((c) => c.change === "unknown")
    .map((c) => ({
      identitySha256: c.identitySha256,
      severity: c.after ?? c.before!,
    }));
  const unresolvedDependencyEdges = [
    ...unresolvedEdges(a).map((edge) => ({
      ...edge,
      side: "before" as const,
    })),
    ...unresolvedEdges(b).map((edge) => ({
      ...edge,
      side: "after" as const,
    })),
  ];
  const unknownDependencies = [
    ...new Set(unresolvedDependencyEdges.map((e) => e.dependencySha256)),
  ].sort();
  const impacted = new Set([
    ...changes.map((c) => c.identitySha256),
    ...unknownDependencies,
    ...unknownComponentCoverage,
    ...findingActions.flatMap((f) => (f.objectSha256 ? [f.objectSha256] : [])),
  ]);
  const reverse = new Map<string, string[]>();
  for (const o of [...a.objects, ...b.objects])
    for (const dependency of o.dependencies) {
      const links = reverse.get(dependency) ?? [];
      links.push(o.identitySha256);
      reverse.set(dependency, links);
    }
  const queue = [...impacted];
  for (let i = 0; i < queue.length; i++)
    for (const consumer of reverse.get(queue[i]!) ?? []) {
      if (!impacted.has(consumer)) {
        impacted.add(consumer);
        queue.push(consumer);
      }
    }
  return {
    complete: inventoryComplete && unknownComponentCoverage.length === 0,
    changes,
    unknownComponentCoverage,
    regressions,
    resolutions,
    unknownFindings,
    findingChanges,
    findingActions,
    unknownDependencies,
    unresolvedDependencyEdges,
    impacted: [...impacted].sort(),
    remediation: [
      ...changes.map((c) => ({
        identitySha256: c.identitySha256,
        action:
          c.kind === "unknown"
            ? "collect-metadata"
            : c.kind === "removed"
              ? "review-removal"
              : "review-change",
        requiresApproval: true,
      })),
      ...unknownComponentCoverage.map((identitySha256) => ({
        identitySha256,
        action: "collect-metadata",
        requiresApproval: true,
      })),
    ],
    provenance: "external-unverified",
    executable: false,
  };
}
export function parseEnterprisePortfolio(input: unknown) {
  const r = exactRecord(input, ["schemaVersion", "kind", "snapshots"]);
  if (r.schemaVersion !== 1 || r.kind !== "persistivo-enterprise-portfolio")
    throw Error("ENTERPRISE_PORTFOLIO");
  const snapshots = unique(
    array(r.snapshots, 40).map(parseEnterpriseSnapshot),
    (s) =>
      [
        s.projectSha256,
        s.scopeSha256,
        s.engine,
        s.version,
        s.environment,
        s.capturedAt,
      ].join(":"),
  );
  if (!snapshots.length) throw Error("ENTERPRISE_EMPTY");
  const totalObjects = snapshots.reduce((n, s) => n + s.objects.length, 0);
  const totalEdges = snapshots.reduce(
    (n, s) => n + s.objects.reduce((k, o) => k + o.dependencies.length, 0),
    0,
  );
  if (totalObjects > 10000 || totalEdges > 50000)
    throw Error("ENTERPRISE_PORTFOLIO_BUDGET");
  return {
    schemaVersion: 1 as const,
    kind: "persistivo-enterprise-portfolio" as const,
    snapshots,
  };
}
export function reviewEnterprisePortfolio(
  input: unknown,
  policyInput: unknown,
) {
  const p = parseOrganizationPolicy(policyInput);
  const { snapshots } = parseEnterprisePortfolio(input);
  // Histories are contiguous version epochs, not buckets that silently join
  // an old deployment to a later rollback across an incompatible upgrade.
  const timelines = new Map<string, Snapshot[]>();
  for (const snapshot of snapshots) {
    const key = [
      snapshot.projectSha256,
      snapshot.scopeSha256,
      snapshot.engine,
      snapshot.environment,
    ].join(":");
    const timeline = timelines.get(key) ?? [];
    timeline.push(snapshot);
    timelines.set(key, timeline);
  }
  const current = new Map<string, Snapshot>();
  const versionTransitions: {
    projectSha256: string;
    scopeSha256: string;
    engine: string;
    environment: string;
    fromVersion: string;
    toVersion: string;
    fromCapturedAt: string;
    toCapturedAt: string;
    reason: "version-mismatch";
  }[] = [];
  const epochs: { snapshots: Snapshot[]; currentVersion: boolean }[] = [];
  for (const [key, timeline] of timelines) {
    timeline.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
    let epoch = [timeline[0]!];
    for (let i = 1; i < timeline.length; i++) {
      const previous = timeline[i - 1]!,
        next = timeline[i]!;
      if (previous.capturedAt === next.capturedAt)
        throw Error("ENTERPRISE_CURRENT_VERSION_AMBIGUOUS");
      if (previous.version !== next.version) {
        epochs.push({ snapshots: epoch, currentVersion: false });
        epoch = [];
        versionTransitions.push({
          projectSha256: next.projectSha256,
          scopeSha256: next.scopeSha256,
          engine: next.engine,
          environment: next.environment,
          fromVersion: previous.version,
          toVersion: next.version,
          fromCapturedAt: previous.capturedAt,
          toCapturedAt: next.capturedAt,
          reason: "version-mismatch",
        });
      }
      epoch.push(next);
    }
    epochs.push({ snapshots: epoch, currentVersion: true });
    current.set(key, timeline.at(-1)!);
  }
  const health = epochs.map(({ snapshots: group, currentVersion }) => {
    const latest = group[group.length - 1]!;
    const history = group.slice(1).map((s, i) => ({
      fromCapturedAt: group[i]!.capturedAt,
      toCapturedAt: s.capturedAt,
      at: s.capturedAt,
      ...compareEnterpriseSnapshots(group[i], s),
    }));
    const observations = group.map((snapshot, index) => {
      const critical = snapshot.findings.filter(
        (f) => f.severity === "critical",
      ).length;
      const high = snapshot.findings.filter(
        (f) => f.severity === "high",
      ).length;
      const observedDrift =
        index === 0
          ? null
          : history[index - 1]!.changes.filter(
              (change) => change.kind !== "unknown",
            ).length;
      const unresolvedDependencyEdges = unresolvedEdges(snapshot);
      const unresolvedDependencies = [
        ...new Set(unresolvedDependencyEdges.map((e) => e.dependencySha256)),
      ].sort();
      const violations = [
        ...(p.requireComplete && unresolvedDependencies.length
          ? ["dependency-coverage"]
          : []),
        ...(critical > p.maxCritical ? ["critical-limit"] : []),
        ...(high > p.maxHigh ? ["high-limit"] : []),
        ...(observedDrift !== null && observedDrift > p.maxDrift
          ? ["drift-limit"]
          : []),
        ...(p.requireComplete && snapshot.coverage !== "declared-complete"
          ? ["coverage"]
          : []),
        ...(p.requireComplete && index > 0 && !history[index - 1]!.complete
          ? ["history-coverage"]
          : []),
      ];
      return {
        capturedAt: snapshot.capturedAt,
        critical,
        high,
        drift: observedDrift,
        coverage: snapshot.coverage,
        unresolvedDependencies,
        unresolvedDependencyEdges,
        violations,
        verdict: violations.length ? "BLOCKED" : "INCONCLUSIVE",
      };
    });
    const { critical, high } = observations.at(-1)!;
    const historicalCriticalMax = Math.max(
      ...observations.map((o) => o.critical),
    );
    const historicalHighMax = Math.max(...observations.map((o) => o.high));
    const drift =
      history.at(-1)?.changes.filter((c) => c.kind !== "unknown").length ?? 0;
    const unknownDrift =
      history.at(-1)?.changes.filter((c) => c.kind === "unknown").length ?? 0;
    const historicalDrift = history.reduce(
      (n, c) => n + c.changes.filter((x) => x.kind !== "unknown").length,
      0,
    );
    const historicalUnknownDrift = history.reduce(
      (n, c) => n + c.changes.filter((x) => x.kind === "unknown").length,
      0,
    );
    const violations = [
      ...(historicalCriticalMax > p.maxCritical ? ["critical-limit"] : []),
      ...(historicalHighMax > p.maxHigh ? ["high-limit"] : []),
      ...(history.some(
        (c) =>
          c.changes.filter((x) => x.kind !== "unknown").length > p.maxDrift,
      )
        ? ["drift-limit"]
        : []),
      ...(p.requireComplete && latest.coverage !== "declared-complete"
        ? ["coverage"]
        : []),
      ...(p.requireComplete &&
      history.some((comparison) => !comparison.complete)
        ? ["history-coverage"]
        : []),
      ...(p.requireComplete &&
      observations.some((o) => o.unresolvedDependencies.length > 0)
        ? ["dependency-coverage"]
        : []),
    ];
    return {
      projectSha256: latest.projectSha256,
      scopeSha256: latest.scopeSha256,
      engine: latest.engine,
      version: latest.version,
      environment: latest.environment,
      capturedAt: latest.capturedAt,
      epochStartedAt: group[0]!.capturedAt,
      currentVersion,
      critical,
      high,
      historicalCriticalMax,
      historicalHighMax,
      observations,
      drift,
      unknownDrift,
      historicalDrift,
      historicalUnknownDrift,
      coverage: latest.coverage,
      findings: latest.findings,
      findingActions: latest.findings.map(findingRemediation),
      violations,
      history,
      verdict: violations.length ? "BLOCKED" : "INCONCLUSIVE",
    };
  });
  const latest = [...current.values()];
  const comparisons = [];
  const incompatible: {
    projectSha256: string;
    scopeSha256: string;
    engine: string;
    from: string;
    to: string;
    fromVersion: string;
    toVersion: string;
    fromCapturedAt: string;
    toCapturedAt: string;
    reason: "version-mismatch";
  }[] = [];
  for (const a of latest)
    for (const b of latest) {
      if (
        environments.indexOf(a.environment) >=
          environments.indexOf(b.environment) ||
        a.projectSha256 !== b.projectSha256 ||
        a.scopeSha256 !== b.scopeSha256 ||
        a.engine !== b.engine
      )
        continue;
      if (a.version !== b.version) {
        incompatible.push({
          projectSha256: a.projectSha256,
          scopeSha256: a.scopeSha256,
          engine: a.engine,
          from: a.environment,
          to: b.environment,
          fromVersion: a.version,
          toVersion: b.version,
          fromCapturedAt: a.capturedAt,
          toCapturedAt: b.capturedAt,
          reason: "version-mismatch",
        });
        continue;
      }
      const comparison = compareEnterpriseSnapshots(a, b);
      const drift = comparison.changes.filter(
        (c) => c.kind !== "unknown",
      ).length;
      const unknownDrift = comparison.changes.filter(
        (c) => c.kind === "unknown",
      ).length;
      const violations = [
        ...(drift > p.maxDrift ? ["drift-limit"] : []),
        ...(p.requireComplete && !comparison.complete
          ? ["comparison-coverage"]
          : []),
        ...(p.requireComplete && comparison.unknownDependencies.length
          ? ["dependency-coverage"]
          : []),
      ];
      comparisons.push({
        projectSha256: a.projectSha256,
        scopeSha256: a.scopeSha256,
        engine: a.engine,
        version: a.version,
        from: a.environment,
        to: b.environment,
        fromCapturedAt: a.capturedAt,
        toCapturedAt: b.capturedAt,
        ...comparison,
        drift,
        unknownDrift,
        violations,
        verdict: violations.length ? "BLOCKED" : "INCONCLUSIVE",
      });
    }
  return {
    schemaVersion: 1,
    kind: "persistivo-enterprise-review",
    policySha256: p.policySha256,
    projects: new Set(snapshots.map((s) => s.projectSha256)).size,
    snapshots: snapshots.length,
    health,
    comparisons,
    incompatible,
    versionTransitions,
    verdict:
      health.some((h) => h.violations.length) ||
      comparisons.some((c) => c.violations.length) ||
      (p.requireComplete &&
        (incompatible.length > 0 || versionTransitions.length > 0))
        ? "BLOCKED"
        : "INCONCLUSIVE",
    incompatiblePolicyViolations: p.requireComplete ? incompatible.length : 0,
    versionTransitionPolicyViolations: p.requireComplete
      ? versionTransitions.length
      : 0,
    provenance: "external-unverified",
    release: "INCONCLUSIVE",
    executable: false,
  };
}
