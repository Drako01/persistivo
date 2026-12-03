# Evidencia y comparación

Separar **STATIC_RISK** (inferencia), **OBSERVED** (hecho medido), assertion verdict y execution status. No mezclar severidad con certeza.

| Veredicto    | Definición                                                          |
| ------------ | ------------------------------------------------------------------- |
| PASS         | Aserción ejecutada, soportada y satisfecha con evidencia suficiente |
| FAIL         | Observación suficiente contradice expectativa                       |
| INCONCLUSIVE | Datos incompletos, error operativo o comparabilidad insuficiente    |
| BLOCKED      | Política o precondición impide ejecutar                             |
| SKIP         | Exclusión explícita con razón                                       |
| CANCELLED    | Interrumpida por usuario/lifecycle                                  |
| UNSUPPORTED  | Capacidad/dialecto no soportado                                     |

Report schema v1 propuesto (no implementado): runId, projectId, engine family/version, imageDigest, adapterVersion, sourceHashes, schemaBefore/AfterDigest, fixtureId/hash/seed, policyVersion, planDigest, targetKind=owned-disposable, timings UTC, executionStatus, completeness, staticFindings, observations, assertionResults, recovery and cleanup, redactionVersion, limitations. Cada resultado contiene ID, scope, expected/observed redactados, source span y razón. Reconciliar recuentos; no ocultar cleanup pending ni estados parciales.

```json
{
  "schemaVersion": 1,
  "runId": "synthetic-example",
  "engine": { "family": "postgresql", "version": "example" },
  "targetKind": "owned-disposable",
  "executionStatus": "completed",
  "assertions": [
    {
      "id": "orders-count-preserved",
      "verdict": "PASS",
      "expected": 120,
      "observed": 120
    },
    { "id": "currency-filled", "verdict": "FAIL", "expected": 0, "observed": 3 }
  ],
  "recovery": { "status": "NOT_RUN" },
  "cleanup": { "status": "cleaned" },
  "limitations": ["synthetic fixture only", "not production validation"]
}
```

Ejemplo ilustrativo, no reporte real. La igualdad de conteos no implica preservación de todas las filas.

## Regresiones

ID estable = rule/assertion ID + object/operation + source identity. Comparabilidad: semántica de check, engine y version compatibles, fixture/seed/scope, política y adapter. Si cambió el contrato/expectativa, changed-expectation, no regresión. PASS→FAIL comparable = introduced; FAIL→FAIL = existing; FAIL→PASS = resolved; PASS→PASS = stable; nuevo ID FAIL = new finding, no atribución a cambio; desconocido o parcial = unknown. No atribuir causalidad a commit. Baseline explícito con digest y motivos de incompatibilidad. Diferencias de rendimiento requieren carga/entorno equivalente y no son estimaciones de producción.

## Export

JSON canónico fuente de verdad; Markdown ejecutivo + detalle + límites; JUnit: FAIL failure, operational error error, blocked/skip/cancel/unsupported skipped con razón y gate independiente, INCONCLUSIVE obligatorio error. Escape XML/MD y no datos crudos. Import schema y hash verificados, no autenticidad automática; provenance external/unverified. Export atomic, límites y preview. Nunca convertir reporte incompleto en aprobación.

## Offline baseline subset

Import accepts only current-rule-version offline evidence v1 and reconciles source/summary counts. The input SHA-256 may be pinned by the caller; matching a digest is not authenticity. Reports remain external-unverified, INCONCLUSIVE, nonexecutable. Comparisons require equal declared PostgreSQL versions and rule versions. Unique ordinals and equal byte hashes identify comparable static source records; duplicate ordinals are ambiguous, changed hashes and removed sources unknown, and inconsistent findings for an equal hash conflicting. New source findings are not runtime regressions. No resolution or release approval is inferred from removed or changed sources. Project identity is unverified because the offline format omits source paths. CLI and central panel share the same validation and comparison adapters.

Imported journal review exports a bounded allowlist of state/count/digest metadata without raw events, run ID or target identity. A claimed completion or cleanup is external-unverified, never PASS. Explicit archive is a redacted local review, not an authentic execution record.

Synthetic integrity reports distinguish in-memory assertion result from global database verdict and NOT_RUN execution status. The fixture, input and contract digests bind reproducible simulations but cannot attest a runtime observation.

A versioned redacted exchange envelope carries aggregate evidence and exact report/manifest digests, targeted at a named ecosystem product. It is a proposed Persistivo-side contract, not proof of consumer compatibility or release approval. See [FRAMEWORK_WORKBENCH](FRAMEWORK_WORKBENCH.md).
