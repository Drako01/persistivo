import test from "node:test";
import assert from "node:assert/strict";
import { ownedServerSnapshot } from "../dist/packages/adapters/src/server-catalog.js";

test("server snapshot rejects aggregate row budget even when individual tables fit", async () => {
  const query = async (sql) => {
    if (sql.includes("information_schema.TABLES"))
      return "a\tInnoDB\tutf8mb4_bin\nb\tInnoDB\tutf8mb4_bin\n";
    if (sql.includes("information_schema.COLUMNS"))
      return "a\tid\t1\tbigint\tNO\tNULL\tPRI\tNULL\nb\tid\t1\tbigint\tNO\tNULL\tPRI\tNULL\n";
    if (sql.includes("information_schema.")) return "";
    return (
      Array.from({ length: 600 }, (_, i) => "V" + i.toString(16)).join("\n") +
      "\n"
    );
  };
  await assert.rejects(
    ownedServerSnapshot(query, "mysql"),
    /SERVER_SNAPSHOT_BUDGET/,
  );
});
