// Bundles the MCP server (mcp/main.ts) to dist/mcp.mjs and writes its static tool manifest, dist/mcp-tools.json,
// which the ArmotuSitio IDE reads to know the tools and that they only read. The VSIX ships no node_modules, so
// the kit and the MCP SDK travel inside the bundle; their license texts go to dist/mcp-licenses.txt.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);
const { metafile } = await build({
  entryPoints: ["mcp/main.ts"],
  outfile: "dist/mcp.mjs",
  bundle: true,
  minify: true,
  format: "esm",
  platform: "node",
  target: "node22",
  legalComments: "none",
  logLevel: "warning",
  metafile: true,
  define: { __PERSISTIVO_VERSION__: JSON.stringify(version) },
  // Bundled CommonJS dependencies still call require().
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});

/** Folder of every bundled package (pnpm nests them under node_modules/.pnpm), keyed by package name. */
const packages = new Map(
  Object.keys(metafile.inputs).flatMap((input) => {
    const found = input.match(/^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//);
    return found ? [[found[2], found[1]]] : [];
  }),
);
const notices = [...packages.keys()].sort().map((name) => {
  const folder = packages.get(name);
  const manifest = JSON.parse(readFileSync(folder + "/package.json", "utf8"));
  const licenseFile = readdirSync(folder).find((file) =>
    /^(?:license|licence|copying)(?:\.(?:md|txt))?$/i.test(file),
  );
  if (!licenseFile)
    throw new Error("No license file for bundled package " + name);
  return (
    "## " +
    name +
    " " +
    manifest.version +
    " (" +
    manifest.license +
    ")\n\n" +
    readFileSync(folder + "/" + licenseFile, "utf8").trim() +
    "\n"
  );
});
writeFileSync(
  "dist/mcp-licenses.txt",
  "Third-party packages bundled in dist/mcp.mjs\n\n" + notices.join("\n"),
);

execFileSync(
  process.execPath,
  [
    "node_modules/@armotusitio/mcp-kit/dist/manifest-cli.js",
    "dist/mcp.mjs",
    "dist/mcp-tools.json",
  ],
  { stdio: "inherit" },
);
