// Packages the language server (server/server.js) for editors that run it on
// their own Node, such as Zed: dist/epitech-lsp.tar.gz holds epitech-lsp/
// with the server, src/, the parser's files (vendor/), the files shared with
// the Neovim plugin (data/) and the server's npm dependencies. Run
// scripts/vendor.js first (npm run package-server does).
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const here = path.join(__dirname, "..");
const dist = path.join(here, "dist");
const out = path.join(dist, "epitech-lsp");

// The server's dependencies and theirs, from node_modules.
function closure(names, seen = new Set()) {
  for (const name of names) {
    if (seen.has(name)) {
      continue;
    }
    seen.add(name);
    const manifest = JSON.parse(fs.readFileSync(path.join(here, "node_modules", name, "package.json"), "utf8"));
    closure(Object.keys(manifest.dependencies || {}), seen);
  }
  return seen;
}

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const part of ["server", "src", "vendor", "data", "LICENSE"]) {
  fs.cpSync(path.join(here, part), path.join(out, part), { recursive: true });
}
const manifest = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8"));
fs.writeFileSync(path.join(out, "package.json"), JSON.stringify({ name: "epitech-lsp", version: manifest.version,
  private: true, license: manifest.license, main: "server/server.js" }, null, 2) + "\n");
for (const name of closure(["vscode-languageserver", "vscode-languageserver-textdocument"])) {
  fs.cpSync(path.join(here, "node_modules", name), path.join(out, "node_modules", name), { recursive: true });
}
execFileSync("tar", ["-czf", path.join(dist, "epitech-lsp.tar.gz"), "-C", dist, "epitech-lsp"]);
console.log(`dist/epitech-lsp.tar.gz (${manifest.version}) is ready`);
