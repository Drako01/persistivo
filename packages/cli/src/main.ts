import { dispatch } from "./commands.js";
const args = process.argv.slice(2);
if (args[0] === "mcp-stdio") {
  if (
    ![2, 3].includes(args.length) ||
    !args[1] ||
    (args.length === 3 && !/^[a-f0-9]{64}$/.test(args[2] ?? ""))
  ) {
    process.stderr.write("MCP_ROOT_REQUIRED\n");
    process.exitCode = 2;
  } else
    void import("./mcp.js")
      .then((m) => m.serveMcp(args[1]!, args[2]))
      .then((code) => {
        process.exitCode = code;
      })
      .catch(() => {
        process.stderr.write("MCP_BLOCKED\n");
        process.exitCode = 4;
      });
} else if (args[0] === "relational-source" || args[0] === "m9-source") {
  void import("./server-source-command.js")
    .then((m) => m.interactiveServerSource(args))
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      process.stderr.write("SERVER_METADATA_BLOCKED\n");
      process.exitCode = 4;
    });
} else if (
  args[0] === "mongodb-rehearse" ||
  args[0] === "mongodb-rehearse-independent" ||
  args[0] === "sqlserver-rehearse-independent" ||
  args[0] === "m9-cleanup" ||
  args[0] === "sqlserver-rehearse" ||
  args[0] === "relational-rehearse" ||
  args[0] === "relational-cleanup" ||
  args[0] === "workspace-rehearse" ||
  args[0] === "workspace-rehearse-independent" ||
  args[0] === "workspace-cleanup"
) {
  void import("./relational-command.js")
    .then((m) => m.interactiveRelational(args))
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      process.stderr.write("RELATIONAL_OPERATION_BLOCKED\n");
      process.exitCode = 4;
    });
} else
  void dispatch(args)
    .then((result) => {
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      process.exitCode = result.code;
    })
    .catch(() => {
      process.stderr.write("OFFLINE_OPERATION_BLOCKED\n");
      process.exitCode = 4;
    });
