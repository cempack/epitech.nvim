// Header sync (C-H1, C-A4): the project header's prototypes follow the
// non-static functions of the .c files that feed it, without markers. A
// prototype is updated where it is, a new one goes after the last synced
// prototype, and only prototypes the sync wrote or adopted before (kept in
// the project state, outside the repository) are removed when their
// function is gone. A port of lua/epitech/header_sync.lua on lines.
"use strict";

const fs = require("fs");
const path = require("path");
const header = require("./header");
const project = require("./project");
const state = require("./state");
const ts = require("./ts");
const util = require("./util");

const BEGIN = "/* epitech.nvim: prototypes (:EpitechSyncHeader) */";
const END = "/* epitech.nvim: end of prototypes */";

const collapse = (text) => text.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")").trim();
const squeeze = (text) => text.replace(/\s+/g, "");

// A definition's prototype: its text up to the end of its declarator,
// whitespace collapsed, plus `;`.
function prototype(fn, source) {
  const declarator = fn.node.childForFieldName("declarator");
  return collapse(source.slice(fn.node.startIndex, declarator.endIndex).replace(/\n/g, " ")) + ";";
}

const cleanDir = (dir) => {
  const clean = dir.replace(/^\.\/+/, "").replace(/\/+$/, "");
  return clean === "." ? "" : clean;
};

// [{ file, prototypes: [{ name, text }] }] for the .c files under dirs
// (tracked, or new and not ignored), sorted; static functions and main left
// out. { error } when the files can't be listed or a directory has no .c
// file: an empty list would remove every prototype the sync owns. read(file)
// (optional) gives an open editor's lines for a file, unsaved changes
// included.
function collect(root, dirs, read = undefined) {
  const pathspecs = dirs.map((dir) => (cleanDir(dir) === "" ? "*.c" : `${cleanDir(dir)}/*.c`));
  const files = project.files(root, pathspecs, { untracked: true });
  if (!files) {
    return { error: "its files can't be listed (is the project in a git repository?)" };
  }
  for (const dir of dirs) {
    const clean = cleanDir(dir);
    const found = clean === "" ? files.length > 0 : files.some((file) => file.startsWith(clean + "/"));
    if (!found) {
      return { error: `no .c file in ${clean === "" ? "." : clean}/` };
    }
  }
  const groups = [];
  const seen = new Set();
  for (const file of files.slice().sort()) {
    const full = path.join(root, file);
    const source = ((read && read(full)) || util.readLines(full)).join("\n");
    const prototypes = ts.withTree(source, (tree) => ts.functions(tree)
      .filter((fn) => !fn.isStatic && fn.name !== "main" && !seen.has(fn.name))
      .map((fn) => {
        seen.add(fn.name);
        return { name: fn.name, text: prototype(fn, source) };
      }));
    if (prototypes.length > 0) {
      groups.push({ file, prototypes });
    }
  }
  return { groups };
}

// Removes the markers of earlier versions; returns the lines and the names
// of the prototypes between them, which the sync owns.
function dropMarkers(lines) {
  const first = lines.findIndex((line) => line.trim() === BEGIN);
  const last = first < 0 ? -1 : lines.findIndex((line, i) => i > first && line.trim() === END);
  if (first < 0 || last < 0) {
    return { lines, owned: [] };
  }
  const owned = ts.withTree(lines.join("\n"), (tree) => ts.prototypes(tree)
    .filter((proto) => proto.row > first && proto.row < last).map((proto) => proto.name));
  const kept = lines.filter((line, i) => !(i === first || i === last
    || (i > first && i < last && /^\/\*\s*[\w./-]+\.c\s*\*\/$/.test(line.trim()))));
  return { lines: kept, owned };
}

const alone = (lines, node) => !/\S/.test(lines[node.startPosition.row].slice(0, node.startPosition.column))
  && !/\S/.test(lines[node.endPosition.row].slice(node.endPosition.column));

// Updates the header's lines from groups; owned lists the names the sync
// wrote or adopted before. Returns { lines, counts, owned } or { error }.
function update(lines, groups, owned = [], formatOptions = undefined) {
  if (!util.guardRows(lines)) {
    return { error: "it has no include guard" };
  }
  const ownedSet = new Set(owned);
  const dropped = dropMarkers(lines);
  lines = dropped.lines;
  dropped.owned.forEach((name) => ownedSet.add(name));
  const migrated = dropped.owned.length > 0;

  const wanted = new Map();
  const order = [];
  for (const group of groups) {
    for (const proto of group.prototypes) {
      wanted.set(proto.name, proto.text);
      order.push(proto.name);
    }
  }

  const counts = { added: 0, changed: 0, removed: 0 };
  const seen = new Set();
  const newOwned = new Set();
  const edits = ts.withTree(lines.join("\n"), (tree) => {
    const result = [];
    for (const proto of ts.prototypes(tree)) {
      const node = proto.node;
      const where = { startRow: node.startPosition.row, startColumn: node.startPosition.column,
        endRow: node.endPosition.row, endColumn: node.endPosition.column };
      if (wanted.has(proto.name)) {
        newOwned.add(proto.name);
        if (seen.has(proto.name)) {
          // the same prototype twice: the later one goes
          if (alone(lines, node)) {
            result.push({ ...where, remove: true });
          }
        } else {
          seen.add(proto.name);
          if (squeeze(node.text) !== squeeze(wanted.get(proto.name))) {
            counts.changed++;
            result.push({ ...where, text: wanted.get(proto.name) });
          }
        }
      } else if (ownedSet.has(proto.name) && alone(lines, node)) {
        counts.removed++;
        result.push({ ...where, remove: true });
      }
    }
    return result;
  });
  const added = order.filter((name) => !seen.has(name));
  counts.added = added.length;

  lines = lines.slice();
  // Last first, by row then column, so an earlier edit on the same row
  // doesn't move the columns of a later one.
  for (const edit of edits.sort((a, b) => b.startRow - a.startRow || b.startColumn - a.startColumn)) {
    if (edit.remove) {
      lines.splice(edit.startRow, edit.endRow - edit.startRow + 1);
      // No double blank line where it was.
      const at = edit.startRow;
      if (at > 0 && at < lines.length && /^\s*$/.test(lines[at - 1]) && /^\s*$/.test(lines[at])) {
        lines.splice(at, 1);
      }
    } else {
      const before = lines[edit.startRow].slice(0, edit.startColumn);
      const after = lines[edit.endRow].slice(edit.endColumn);
      lines.splice(edit.startRow, edit.endRow - edit.startRow + 1, before + edit.text + after);
    }
  }

  if (added.length > 0) {
    // After the last prototype the sync keeps, else at the end of the guard.
    const after = ts.withTree(lines.join("\n"), (tree) => {
      let row;
      for (const proto of ts.prototypes(tree)) {
        if (newOwned.has(proto.name)) {
          row = proto.node.endPosition.row + 1;
        }
      }
      return row;
    });
    const texts = added.map((name) => wanted.get(name));
    if (after !== undefined) {
      lines.splice(after, 0, ...texts);
    } else {
      const endif = util.guardRows(lines)[2];
      let at = endif - 1;
      while (at > 0 && /^\s*$/.test(lines[at - 1])) {
        at--;
      }
      lines.splice(at, endif - 1 - at, "", ...texts, "");
    }
    added.forEach((name) => newOwned.add(name));
  }

  if (edits.length > 0 || added.length > 0 || migrated) {
    lines = util.formatLines(lines, formatOptions);
  }
  return { lines, counts, owned: [...newOwned].sort() };
}

const summary = (counts) => `${counts.added} added · ${counts.changed} changed · ${counts.removed} removed`;

// The directories that feed the header by default: src/ when it has .c
// files, else the project's root.
function defaultDirs(root) {
  const inSrc = project.files(root, ["src/*.c"], { untracked: true });
  return inSrc && inSrc.length > 0 ? ["src"] : ["."];
}

// Syncs the project at root into headerFile (asked or known by the caller)
// with dirs (default: the remembered ones, else defaultDirs). Writes the
// header (unless options.write is false, for an editor that applies the
// returned lines itself) and the state. options.read: see collect. Returns
// { file, lines, counts, summary } or { error }.
function run(root, options = {}) {
  const remembered = state.get(root);
  const headerFile = options.headerFile || util.knownProjectHeader(root, remembered);
  if (!headerFile) {
    return { error: "the project has several headers: choose one", choices: util.headerChoices(root) };
  }
  const dirs = options.dirs || remembered.header_dirs || defaultDirs(root);
  const relative = util.relative(headerFile, root) || headerFile;
  const collected = collect(root, dirs, options.read);
  if (collected.error) {
    return { error: `Can't sync ${relative}: ${collected.error}` };
  }
  let lines = (options.read && options.read(headerFile)) || util.readLines(headerFile);
  if (util.isEmpty(lines) && !fs.existsSync(headerFile)) {
    const name = project.name(root);
    lines = header.newHeaderFile(headerFile, name, `Declarations for ${name}`, String(new Date().getFullYear()));
  }
  const result = update(lines, collected.groups, remembered.header_synced || [], options.formatOptions);
  if (result.error) {
    return { error: `Can't sync ${relative}: ${result.error}` };
  }
  if (options.write !== false) {
    util.writeLines(headerFile, result.lines);
  }
  const rel = util.relative(headerFile, root);
  state.update(root, { header_dirs: dirs, header_synced: result.owned,
    ...(options.headerFile && rel ? { header: rel } : {}) });
  return { file: headerFile, lines: result.lines, counts: result.counts, summary: `${relative}: ${summary(result.counts)}` };
}

module.exports = { BEGIN, END, prototype, collect, update, summary, defaultDirs, run };
