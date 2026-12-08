// Per-project state for the VS Code extension, the language server and the
// command-line tools, outside the student's repository (CLAUDE.md ground
// rule 2), as project.lua's state(): the project header, the directories
// that feed it, the prototypes header sync owns. One JSON file keyed by the
// absolute root, shared by VS Code and Zed on the same machine.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

function file() {
  if (process.env.EPITECH_STATE_FILE) {
    return process.env.EPITECH_STATE_FILE;
  }
  const base = process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state");
  return path.join(base, "epitech-lsp", "projects.json");
}

function readAll() {
  try {
    const value = JSON.parse(fs.readFileSync(file(), "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function get(root) {
  const all = readAll();
  const key = path.resolve(root);
  return Object.hasOwn(all, key) && all[key] && typeof all[key] === "object" ? all[key] : {};
}

function save(root, value) {
  const all = readAll();
  all[path.resolve(root)] = value;
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(all, null, 2) + "\n");
}

// Merges fields into the root's state.
function update(root, fields) {
  save(root, { ...get(root), ...fields });
}

module.exports = { file, get, save, update };
