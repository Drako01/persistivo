// Private Unix-socket integration harness, same session implementation as Docker.
import { spawn } from "node:child_process";
import { fixedPsqlSession } from "../../dist/packages/adapters/src/fixed-psql-session.js";
import { statementProgram } from "../../dist/packages/adapters/src/statement-program.js";
export function openStatementSession({ bin, env, socket }) {
  const allowed = statementProgram()
    .steps.filter((s) => s.sql && !s.snapshot)
    .map((s) => s.sql);
  const child = spawn(
    bin + "/psql",
    [
      "-h",
      socket,
      "-p",
      "55432",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-w",
      "-X",
      "-q",
      "-A",
      "-t",
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      "VERBOSITY=verbose",
    ],
    { env, shell: false, stdio: ["pipe", "pipe", "pipe"] },
  );
  const session = fixedPsqlSession(child, allowed);
  return {
    execute: (sql) => session.execute(sql, 10000),
    close: session.close,
  };
}
