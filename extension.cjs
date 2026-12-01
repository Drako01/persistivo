const vscode = require("vscode");

exports.activate = async function activate(context) {
  const host = await import("./dist/packages/extension/src/host.js");
  return host.activate(vscode, context);
};
