import { socketMount } from "../../core/src/runtime-contract.js";

// Fixed synthetic archive in a bounded tmpfs, never supplied by a workspace or copied to the host.
// Distinct database in the SAME owned container: not independent target restore qualification.
const db = "persistivo_restore_fixture",
  archive = "/tmp/persistivo-qualification.dump";
const auth = ["-h", socketMount, "-U", "postgres", "-w"] as const;
export const backupProgram = [
  {
    id: "backup-create-db",
    argv: ["createdb", ...auth, "-O", "persistivo_fixture", db],
    expected: "",
  },
  {
    id: "backup-dump",
    argv: [
      "pg_dump",
      ...auth,
      "-d",
      "postgres",
      "--schema=persistivo_fixture",
      "--format=custom",
      "--no-owner",
      "--no-privileges",
      "--file",
      archive,
    ],
    expected: "",
  },
  {
    id: "backup-restore",
    argv: [
      "pg_restore",
      ...auth,
      "--dbname",
      db,
      "--exit-on-error",
      "--single-transaction",
      "--no-owner",
      "--no-privileges",
      "--role=persistivo_fixture",
      archive,
    ],
    expected: "",
  },
  {
    id: "backup-verify",
    argv: [
      "psql",
      ...auth,
      "-X",
      "-q",
      "-A",
      "-t",
      "-v",
      "ON_ERROR_STOP=1",
      "-d",
      db,
      "-c",
      "SET ROLE persistivo_fixture; SELECT count(*),sum(amount),count(*) FILTER (WHERE (id,amount,reference) IN ((1,10,'synthetic'),(2,20,'synthetic'),(3,30,'fixed'),(4,40,'fixed'))), (SELECT count(*) FROM information_schema.columns WHERE table_schema='persistivo_fixture' AND table_name='orders' AND is_nullable='NO'), (SELECT count(*) FROM information_schema.table_constraints WHERE table_schema='persistivo_fixture' AND table_name='orders' AND constraint_type='PRIMARY KEY') FROM persistivo_fixture.orders;",
    ],
    expected: "4|100|4|3|1",
  },
] as const;
