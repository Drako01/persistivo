# Datos, fixtures e invariantes de negocio

Estado: especificación, no DSL ejecutable aún.

## Fixture

Default: base sintética determinista (seed, clock, versión, dataset hash). Ejemplo retail: tenants A/B, customer/order/payment, nulls, duplicados controlados, límites de tipo, referencias huérfanas en casos negativos, transiciones. Datos nunca reales. No copiar dumps de producción. Dataset límite configurable y acotado; registrar selección, exclusiones y versión. IDs y valores sensibles se omiten en reportes por defecto.

## DSL declarativa (propuesta)

```yaml
schemaVersion: 1
engine: postgresql
fixture:
  id: synthetic-orders-v1
  seed: 42
migrations:
  directory: ./migrations
  ordering: explicit
  files: [001_initial.sql, 002_add_currency.sql]
assertions:
  - id: orders-count-preserved
    kind: rowCountUnchanged
    table: public.orders
  - id: currency-filled
    kind: nullCount
    table: public.orders
    column: currency
    equals: 0
  - id: unique-external-id
    kind: duplicateCount
    table: public.orders
    columns: [tenant_id, external_id]
    equals: 0
  - id: amount-preserved
    kind: aggregateUnchanged
    table: public.orders
    column: amount_cents
    aggregate: sum
recovery:
  mode: authored-down
  files: [002_add_currency.down.sql]
```

La ruta de down es explícita; no se descubre por heurística para ejecutar. No eval, JS, arbitrary SELECT, funciones definidas por usuario ni interpolación de identificadores no validados. Adapter genera consultas parametrizadas y allowlisted únicamente en sandbox. Validación: schemaVersion, IDs únicos, existencia de tabla/columna, tipos, límites, scope y dependency. No interpretar SQL NULL como cero.

## Operadores

- rowCount, rowCountUnchanged, nullCount, duplicateCount (clave compuesta y semántica null explícitas).
- foreignKeyViolations, rangeViolationCount, checkConstraintValidation y requiredObject.
- aggregateUnchanged (sum/min/max con precisión decimal y política null), selectedValueUnchanged por claves sintéticas.
- expectedTransition, backfillComplete, expectedSchema, restoreEquivalent (scope explícito).
- Checksums de subconjunto solo con serialización canónica, orden, collation/tipo y límites definidos; no hash de tabla gigante por defecto.

## Semántica

Comparación antes/después exige dataset y scope equivalentes. Un conteo igual no prueba que las filas sean las mismas; checksum parcial no prueba integridad global; ausencia de violaciones bajo fixture no prueba producción. Precondition failure -> BLOCKED; consulta error/truncated -> INCONCLUSIVE; observación suficiente que contradice expectativa -> FAIL. Mostrar cantidad esperada/observada segura, no raw row. Si un tipo/engine no soporta operador, UNSUPPORTED.

## Expand/contract

Modelar fase expand (nueva columna/tabla compatible), dual-write/backfill (explícitamente modelado), verificación de consumidores antiguos/nuevos y contract (remover recurso solo tras gate). Contractivo puede aportar evidencia externa de API, no reemplaza invariantes de BD. No prometer compatibilidad de despliegue real sin pruebas de consumidores; registrar unknown.

## Implemented synthetic-only subset

See [SYNTHETIC_INTEGRITY](SYNTHETIC_INTEGRITY.md). JSON assertion DSL runs against deterministic generated rows in memory, with allowlisted synthetic mutations and explicit comparison semantics. Not a SQL evaluator or database assertion adapter. No production input, custom SQL or live observations; release remains INCONCLUSIVE.

## M4 — candidate runtime tuple assertions

The existing schemaVersion 1 typed relational plan for SQLite, MySQL and MariaDB now also accepts `tuple-duplicate-count` (2–8 distinct validated column identifiers; explicit `nulls: distinct|equal`) and `tuple-orphan-count` (2–8 ordered source and target columns; MATCH SIMPLE NULL semantics). The former counts violating groups, not excess rows. Comparisons use the engine's actual column collation. Both queries are fixed SELECT templates executed only through the existing owned-target rehearsal flow; no arbitrary SQL or source-row access is introduced. PostgreSQL parity and remaining M4 operators and qualification are pending.
