import { describeProductEngine } from "./product-engine-registry.js";
import { compileRelationalPlan } from "./relational-plan.js";
import { compileMongoFixturePlan } from "./mongodb-plan.js";
import { compileSqlServerFixturePlan } from "./sqlserver-fixture-plan.js";
import { parseProjectConfig } from "./project-config.js";
import {
  parseWorkspaceStatement,
  validateWorkspaceState,
} from "./workspace-sql.js";

const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const field = (name: string, nullable = false, primary = false) => ({
  name,
  type: "integer",
  nullable,
  primary,
});
const count = { id: "row_count", kind: "count", table: "orders", expected: 2 };
const filled = {
  id: "filled",
  kind: "null-count",
  table: "orders",
  column: "status_code",
  expected: 0,
};

export function syntheticDemo(
  engine: unknown,
  version: string,
  variant: unknown,
) {
  if (variant !== "safe" && variant !== "regressed")
    throw Error("DEMO_VARIANT");
  const profile = describeProductEngine(engine, version);
  if (profile.versionStatus !== "candidate") throw Error("DEMO_VERSION");
  const family = profile.family;
  const entries: { path: string; content: string }[] = [];
  const add = (path: string, content: string) =>
    entries.push({ path, content });
  if (family === "postgresql") {
    const initial = [
      "CREATE TABLE orders (id integer PRIMARY KEY, amount integer NOT NULL);",
      "INSERT INTO orders (id, amount) VALUES (1, 10);",
      "INSERT INTO orders (id, amount) VALUES (2, 20);",
    ];
    const up = [
      "ALTER TABLE orders ADD COLUMN status_code integer;",
      ...(variant === "safe"
        ? ["UPDATE orders SET status_code = 1 WHERE status_code IS NULL;"]
        : []),
    ];
    validateWorkspaceState([...initial, ...up].map(parseWorkspaceStatement));
    const config = {
      schemaVersion: 1,
      engine: family,
      version,
      directory: "migrations",
      mode: "offline",
      integrity: { schemaVersion: 1, up: [count, filled] },
    };
    parseProjectConfig(config);
    add("persistivo.json", json(config));
    add("migrations/001_initial.sql", initial.join("\n") + "\n");
    add("migrations/002_expand.sql", up.join("\n") + "\n");
  } else if (family === "mongodb") {
    const plan = {
      schemaVersion: 1,
      kind: "mongodb-synthetic-plan",
      version,
      rows: 16,
      seed: 42,
      variant,
      topology: "standalone",
    };
    compileMongoFixturePlan(plan);
    add("mongo-plan.json", json(plan));
  } else if (family === "sqlserver") {
    const plan = {
      schemaVersion: 1,
      kind: "sqlserver-synthetic-plan",
      version,
      rows: 16,
      seed: 42,
      variant,
      license: "developer-nonproduction",
    };
    compileSqlServerFixturePlan(plan);
    add("sqlserver-plan.json", json(plan));
  } else {
    const up = [
      {
        kind: "add-column",
        table: "orders",
        column: field("status_code", true),
      },
      ...(variant === "safe"
        ? [
            {
              kind: "backfill-null",
              table: "orders",
              column: "status_code",
              value: 1,
            },
          ]
        : []),
    ];
    const plan = {
      schemaVersion: 1,
      engine: family,
      version,
      setup: [
        {
          kind: "create-table",
          table: "orders",
          columns: [field("id", false, true), field("amount")],
        },
        ...[1, 2].map((id) => ({
          kind: "insert",
          table: "orders",
          columns: ["id", "amount"],
          values: [id, id * 10],
        })),
      ],
      up,
      down: [{ kind: "drop-column", table: "orders", column: "status_code" }],
      forward: up,
      beforeChecks: [count],
      afterChecks: [count, filled],
    };
    compileRelationalPlan(plan);
    add("relational.json", json(plan));
  }
  return {
    engine: family,
    version,
    variant,
    directory: "persistivo-demo-" + family + "-" + variant,
    entries,
    executable: false as const,
    release: "INCONCLUSIVE" as const,
  };
}
