import type { RuntimeObserver } from "./operation-progress.js";
import type { RelationalPlan } from "../../core/src/relational-plan.js";
import type { Approve } from "./runtime-qualification.js";
import type { rehearseSqlite } from "./sqlite-runtime.js";
import type { rehearseServer } from "./server-runtime.js";
import type { captureLocalSqliteCatalog } from "./relational-catalog-service.js";
import type { captureServerSource } from "./server-source.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
type Report =
  | Awaited<ReturnType<typeof rehearseSqlite>>
  | Awaited<ReturnType<typeof rehearseServer>>;
type ServerOptions = Parameters<typeof captureServerSource>[0];
type Source =
  | { kind: "sqlite"; root: string; file: string }
  | { kind: "server"; options: ServerOptions };
type Execution = {
  root: string;
  file: string;
  imageDigest?: string;
  approve: Approve;
  signal?: AbortSignal;
  sourceSha256: string;
  plan: RelationalPlan;
  observer?: RuntimeObserver;
};
type Catalog =
  | Awaited<ReturnType<typeof captureLocalSqliteCatalog>>
  | Awaited<ReturnType<typeof captureServerSource>>;
export interface RelationalOperationalAdapter {
  readonly family: RelationalPlan["engine"];
  describe(
    version: string,
  ): ReturnType<ReturnType<typeof resolveEngine>["describe"]>;
  rehearse(request: Execution): Promise<Report>;
  capture(request: Source): Promise<Catalog>;
}
function server(family: "mysql" | "mariadb"): RelationalOperationalAdapter {
  return Object.freeze({
    family,
    describe: (version: string) => resolveEngine(family).describe(version),
    async rehearse(r: Execution) {
      if (r.plan.engine !== family || !r.imageDigest)
        throw Error("SERVER_ADAPTER_BINDING");
      const { rehearseServer } = await import("./server-runtime.js");
      return rehearseServer(
        r.root,
        r.file,
        r.imageDigest,
        r.approve,
        r.signal,
        r.sourceSha256,
        r.observer,
      );
    },
    async capture(r: Source) {
      if (r.kind !== "server") throw Error("SERVER_SOURCE_KIND");
      const { parseServerSource, captureServerSource } = await import(
          "./server-source.js"
        ),
        { readLocalJson } = await import("./local-file.js");
      const p = parseServerSource(
        (await readLocalJson(r.options.root, r.options.profileFile, 8192))
          .value,
      );
      if (p.engine !== family) throw Error("SERVER_ADAPTER_BINDING");
      return captureServerSource({ ...r.options, expectedEngine: family });
    },
  });
}
const sqlite: RelationalOperationalAdapter = Object.freeze({
  family: "sqlite",
  describe: (version: string) => resolveEngine("sqlite").describe(version),
  async rehearse(r: Execution) {
    if (r.plan.engine !== "sqlite" || r.imageDigest !== undefined)
      throw Error("SQLITE_ADAPTER_BINDING");
    const { rehearseSqlite } = await import("./sqlite-runtime.js");
    return rehearseSqlite(
      r.root,
      r.file,
      r.approve,
      r.signal,
      r.sourceSha256,
      r.observer,
    );
  },
  async capture(r: Source) {
    if (r.kind !== "sqlite") throw Error("SQLITE_SOURCE_KIND");
    const { captureLocalSqliteCatalog } = await import(
      "./relational-catalog-service.js"
    );
    return captureLocalSqliteCatalog(r.root, r.file);
  },
});
const registry = new Map<
  RelationalPlan["engine"],
  RelationalOperationalAdapter
>([
  ["mysql", server("mysql")],
  ["mariadb", server("mariadb")],
  ["sqlite", sqlite],
]);
export function resolveRelationalAdapter(family: RelationalPlan["engine"]) {
  const adapter = registry.get(family);
  if (!adapter) throw Error("RELATIONAL_ADAPTER_UNSUPPORTED");
  return adapter;
}
