import {
  workspaceDataQuery,
  workspaceLimits,
  isWorkspaceDecimal,
  type WorkspaceDataModel,
  type WorkspaceValue,
} from "../../core/src/workspace-sql.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { hash } from "./runtime-preflight.js";
const canonical = (rows: readonly WorkspaceValue[][]) =>
  rows.map((r) => JSON.stringify(r)).sort();
export async function observeWorkspaceData(
  model: WorkspaceDataModel,
  query: (sql: string) => Promise<string>,
) {
  const observations: {
    tableSha256: string;
    expectedRows: number;
    observedRows: number;
    expectedSha256: string;
    observedSha256: string;
    matched: boolean;
  }[] = [];
  for (const t of model) {
    const raw = await query(workspaceDataQuery(t));
    if (Buffer.byteLength(raw) > 262144) throw Error("WORKSPACE_DATA_LIMIT");
    const values = parseStrictJson(raw);
    if (
      !Array.isArray(values) ||
      values.length > workspaceLimits.rows + 1 ||
      values.some(
        (r) =>
          !Array.isArray(r) ||
          r.length !== t.columns.length ||
          r.some(
            (v, i) =>
              v !== null &&
              typeof v !== "boolean" &&
              !(
                t.decimalColumns?.includes(t.columns[i]!) &&
                isWorkspaceDecimal(v)
              ) &&
              !(
                typeof v === "number" &&
                Number.isSafeInteger(v) &&
                Math.abs(v) <= 999999999
              ),
          ),
      )
    )
      throw Error("WORKSPACE_DATA_INVALID");
    const expected = canonical(t.rows),
      actual = canonical(values as WorkspaceValue[][]);
    observations.push({
      tableSha256: hash(t.table),
      expectedRows: t.rows.length,
      observedRows: values.length,
      expectedSha256: hash(JSON.stringify(expected)),
      observedSha256: hash(JSON.stringify(actual)),
      matched: JSON.stringify(expected) === JSON.stringify(actual),
    });
  }
  return { matched: observations.every((v) => v.matched), observations };
}
