import { isM9RehearsalVersion } from "./m9-engine-versions.js";
import { exactRecord, boundedInteger } from "./rehearsal-contract.js";

export function parseSqlServerFixturePlan(input: unknown) {
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "version",
    "seed",
    "rows",
    "variant",
    "license",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "sqlserver-synthetic-plan" ||
    !isM9RehearsalVersion("sqlserver", r.version) ||
    (r.variant !== "safe" &&
      r.variant !== "regressed" &&
      r.variant !== "same-total") ||
    r.license !== "developer-nonproduction"
  )
    throw Error("SQLSERVER_PLAN_INVALID");
  return {
    schemaVersion: 1 as const,
    kind: "sqlserver-synthetic-plan" as const,
    version: r.version,
    seed: boundedInteger(r.seed, 0, 4294967295),
    rows: boundedInteger(r.rows, 8, 100),
    variant: r.variant,
    license: "developer-nonproduction" as const,
  };
}

export function compileSqlServerFixturePlan(input: unknown) {
  const plan = parseSqlServerFixturePlan(input);
  let state = plan.seed;
  const values = Array.from({ length: plan.rows }, (_, i) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return [i + 1, 1 + (state % 10000)] as const;
  });
  const sum = values.reduce((n, v) => n + v[1], 0);
  const setup = [
    "CREATE TABLE [fixture].[orders] ([id] int NOT NULL PRIMARY KEY, [amount] int NOT NULL CHECK ([amount]>=0));",
    "INSERT INTO [fixture].[orders] ([id],[amount]) VALUES " +
      values.map((v) => "(" + v.join(",") + ")").join(",") +
      ";",
    // Exact synthetic transaction probes. Each is a single native session.
    "BEGIN TRAN; UPDATE [fixture].[orders] SET [amount]=[amount]+1 WHERE [id]=1; ROLLBACK TRAN; IF (SELECT [amount] FROM [fixture].[orders] WHERE [id]=1)<>" +
      values[0]![1] +
      " THROW 51001,'TRANSACTION_ROLLBACK_INVARIANT',1;",
    "BEGIN TRAN; SAVE TRAN persistivo_savepoint; UPDATE [fixture].[orders] SET [amount]=[amount]+1 WHERE [id]=1; ROLLBACK TRAN persistivo_savepoint; COMMIT TRAN; IF (SELECT [amount] FROM [fixture].[orders] WHERE [id]=1)<>" +
      values[0]![1] +
      " THROW 51002,'SAVEPOINT_INVARIANT',1;",
  ];
  const up = [
    "ALTER TABLE [fixture].[orders] ADD [currency] char(3) NULL;",
    ...(plan.variant !== "regressed"
      ? [
          "UPDATE [fixture].[orders] SET [currency]='ARS' WHERE [currency] IS NULL;",
          "ALTER TABLE [fixture].[orders] ALTER COLUMN [currency] char(3) NOT NULL;",
        ]
      : []),
    ...(plan.variant === "same-total"
      ? [
          "UPDATE [fixture].[orders] SET [amount]=CASE [id] WHEN 1 THEN " +
            (values[0]![1] + 1) +
            " WHEN 2 THEN " +
            (values[1]![1] - 1) +
            " END WHERE [id] IN (1,2);",
        ]
      : []),
    "CREATE INDEX [currency_idx] ON [fixture].[orders] ([currency]);",
  ];
  const down = [
    "DROP INDEX [currency_idx] ON [fixture].[orders];",
    "ALTER TABLE [fixture].[orders] DROP COLUMN [currency];",
  ];
  const base = [
    {
      id: "row-count",
      sql: "SELECT COUNT_BIG(*) FROM [fixture].[orders];",
      expected: plan.rows,
    },
    {
      id: "amount-sum",
      sql: "SELECT COALESCE(SUM(CONVERT(bigint,[amount])),0) FROM [fixture].[orders];",
      expected: sum,
    },
    {
      id: "key-value-mismatch",
      sql:
        "SELECT COUNT_BIG(*) FROM [fixture].[orders] AS actual WHERE NOT EXISTS (SELECT 1 FROM (VALUES " +
        values.map((v) => "(" + v.join(",") + ")").join(",") +
        ") AS expected([id],[amount]) WHERE expected.[id]=actual.[id] AND expected.[amount]=actual.[amount]);",
      expected: 0,
    },
  ];
  return {
    plan,
    setup,
    up,
    down,
    forward: [...up],
    beforeChecks: [
      ...base,
      {
        id: "currency-column",
        sql: "SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID(N'fixture.orders') AND name=N'currency';",
        expected: 0,
      },
    ],
    afterChecks: [
      ...base,
      {
        id: "missing-currency",
        sql: "SELECT COUNT_BIG(*) FROM [fixture].[orders] WHERE [currency] IS NULL OR [currency]<>'ARS';",
        expected: 0,
      },
      {
        id: "nullable-currency",
        sql: "SELECT CASE WHEN EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(N'fixture.orders') AND name=N'currency' AND is_nullable=0 AND system_type_id=175 AND max_length=3) THEN 0 ELSE 1 END;",
        expected: 0,
      },
      {
        id: "currency-index",
        sql: "SELECT COUNT(*) FROM sys.indexes AS i WHERE i.object_id=OBJECT_ID(N'fixture.orders') AND i.name=N'currency_idx' AND i.type=2 AND i.is_unique=0 AND i.is_disabled=0 AND i.is_hypothetical=0 AND i.has_filter=0 AND (SELECT COUNT(*) FROM sys.index_columns AS ic WHERE ic.object_id=i.object_id AND ic.index_id=i.index_id AND (ic.key_ordinal>0 OR ic.is_included_column=1))=1 AND EXISTS (SELECT 1 FROM sys.index_columns AS ic JOIN sys.columns AS c ON c.object_id=ic.object_id AND c.column_id=ic.column_id WHERE ic.object_id=i.object_id AND ic.index_id=i.index_id AND ic.key_ordinal=1 AND ic.is_descending_key=0 AND c.name=N'currency');",
        expected: 1,
      },
    ],
  };
}
