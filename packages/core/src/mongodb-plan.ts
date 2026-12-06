import { isM9RehearsalVersion } from "./m9-engine-versions.js";
import { boundedInteger, exactRecord } from "./rehearsal-contract.js";

// Independent document model. No arbitrary BSON operators, user documents,
// Javascript, URI, credentials, namespace selection or external data allowed.
type Variant = "safe" | "regressed" | "same-total";
export type MongoTopology = "standalone" | "single-node-replica";
export function mongoTopology(value: unknown): MongoTopology {
  if (value !== "standalone" && value !== "single-node-replica")
    throw Error("MONGO_TOPOLOGY_INVALID");
  return value;
}
export function parseMongoFixturePlan(input: unknown) {
  const explicit =
    !!input && typeof input === "object" && Object.hasOwn(input, "topology");
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "version",
    "seed",
    "rows",
    "variant",
    ...(explicit ? ["topology"] : []),
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "mongodb-synthetic-plan" ||
    !isM9RehearsalVersion("mongodb", r.version) ||
    (r.variant !== "safe" &&
      r.variant !== "regressed" &&
      r.variant !== "same-total")
  )
    throw Error("MONGO_PLAN_INVALID");
  return {
    schemaVersion: 1 as const,
    kind: "mongodb-synthetic-plan" as const,
    version: r.version,
    seed: boundedInteger(r.seed, 0, 4294967295),
    rows: boundedInteger(r.rows, 8, 100),
    variant: r.variant as Variant,
    topology: explicit ? mongoTopology(r.topology) : ("standalone" as const),
  };
}
export type MongoFixturePlan = ReturnType<typeof parseMongoFixturePlan>;

const collection = "orders";
const validator = (requiredCurrency: boolean) => ({
  $jsonSchema: {
    bsonType: "object",
    required: ["_id", "amount", ...(requiredCurrency ? ["currency"] : [])],
    additionalProperties: false,
    properties: {
      _id: { bsonType: "int", minimum: 1 },
      amount: { bsonType: "int", minimum: 0 },
      ...(requiredCurrency ? { currency: { enum: ["ARS"] } } : {}),
    },
  },
});

export function compileMongoFixturePlan(input: unknown) {
  const plan = parseMongoFixturePlan(input);
  // Exact integer fixture; sum is deterministic and within safe integer limits.
  let state = plan.seed;
  const documents = Array.from({ length: plan.rows }, (_, i) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return { _id: i + 1, amount: 1 + (state % 10000) };
  });
  const sum = documents.reduce((n, doc) => n + doc.amount, 0);
  const setup = [
    {
      create: collection,
      validator: validator(false),
      validationLevel: "strict",
      validationAction: "error",
    },
    { insert: collection, documents, ordered: true },
  ];
  // Intermediate validator accepts the additional field before the backfill.
  const transition = {
    ...validator(false).$jsonSchema,
    properties: {
      ...validator(false).$jsonSchema.properties,
      currency: { enum: ["ARS"] },
    },
  };
  const permissiveCurrency = {
    collMod: collection,
    validator: { $jsonSchema: transition },
  };
  const strictCurrency = { collMod: collection, validator: validator(true) };
  const backfill = {
    update: collection,
    updates: [
      {
        q: { currency: { $exists: false } },
        u: { $set: { currency: "ARS" } },
        multi: true,
      },
    ],
  };
  // Deliberately preserve the aggregate while corrupting two synthetic key/value pairs.
  const balancedCorruption = {
    update: collection,
    updates: [
      {
        q: { _id: documents[0]!._id },
        u: { $set: { amount: documents[0]!.amount + 1 } },
        multi: false,
      },
      {
        q: { _id: documents[1]!._id },
        u: { $set: { amount: documents[1]!.amount - 1 } },
        multi: false,
      },
    ],
    ordered: true,
  };
  const transactionProbe = {
    transactionProbe: "abort-and-commit",
    documents: documents.slice(0, 2),
  } as const;
  const up = [
    permissiveCurrency,
    ...(plan.variant !== "regressed" ? [backfill] : []),
    ...(plan.variant === "same-total" ? [balancedCorruption] : []),
    strictCurrency,
    {
      createIndexes: collection,
      indexes: [{ key: { currency: 1 }, name: "currency_idx" }],
    },
  ];
  const down = [
    permissiveCurrency,
    {
      update: collection,
      updates: [{ q: {}, u: { $unset: { currency: "" } }, multi: true }],
    },
    { dropIndexes: collection, index: "currency_idx" },
    { collMod: collection, validator: validator(false) },
  ];
  const checks = (currency: boolean) => [
    {
      id: "row-count",
      command: { count: collection, query: {} },
      field: "n",
      expected: plan.rows,
    },
    {
      id: "missing-currency",
      command: { count: collection, query: { currency: { $exists: false } } },
      field: "n",
      expected: currency ? 0 : plan.rows,
    },
    {
      id: "amount-sum",
      command: {
        aggregate: collection,
        pipeline: [{ $group: { _id: null, total: { $sum: "$amount" } } }],
        cursor: {},
      },
      field: "cursor.firstBatch.0.total",
      expected: sum,
    },
    {
      id: "currency-index",
      command: { listIndexes: collection, cursor: { batchSize: 16 } },
      field: "@currency-index",
      expected: currency ? 1 : 0,
    },
    {
      id: "currency-validator",
      command: {
        listCollections: 1,
        filter: { name: collection },
        cursor: { batchSize: 2 },
      },
      field: "@currency-validator",
      expected: currency ? 1 : 0,
    },
    {
      id: "invalid-amount",
      command: {
        count: collection,
        query: {
          $or: [{ amount: { $not: { $type: "int" } } }, { amount: { $lt: 0 } }],
        },
      },
      field: "n",
      expected: 0,
    },
    {
      id: "key-value-mismatch",
      command: {
        count: collection,
        query: {
          $expr: {
            $not: [
              {
                $and: [
                  { $eq: [{ $type: "$_id" }, "int"] },
                  { $eq: [{ $type: "$amount" }, "int"] },
                  {
                    $or: documents.map(({ _id, amount }) => ({
                      $and: [
                        { $eq: ["$_id", _id] },
                        { $eq: ["$amount", amount] },
                      ],
                    })),
                  },
                ],
              },
            ],
          },
        },
      },
      field: "n",
      expected: 0,
    },
    {
      id: "invalid-currency",
      command: {
        count: collection,
        query: {
          $expr: {
            $and: [
              { $ne: [{ $type: "$currency" }, "missing"] },
              {
                $or: [
                  { $ne: [{ $type: "$currency" }, "string"] },
                  { $ne: ["$currency", "ARS"] },
                ],
              },
            ],
          },
        },
      },
      field: "n",
      expected: 0,
    },
  ];
  return {
    plan,
    setup:
      plan.topology === "single-node-replica"
        ? [...setup, transactionProbe]
        : setup,
    up,
    down,
    forward: structuredClone(up),
    beforeChecks: checks(false),
    afterChecks: checks(true),
    // A replica plan includes explicit DML transaction probes; no DDL transaction claim.
    topology: plan.topology,
    transactionClaim: false as const,
    transactionProbeRequired: plan.topology === "single-node-replica",
  };
}
