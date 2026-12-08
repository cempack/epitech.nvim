// Move the selected functions to another .c file (C-O3: at most 10
// functions per file), with the static helpers only they use. A static
// helper both files need has to become non-static, which counts against the
// 5 non-static functions per file: the caller asks first (plan().shared).
// Then the Makefile and the project header follow. A port of
// lua/epitech/split.lua on lines; the hosts write the files.
"use strict";

const path = require("path");
const header = require("./header");
const project = require("./project");
const scaffold = require("./scaffold");
const ts = require("./ts");
const util = require("./util");

// The names of this file's functions that fn mentions (calls or pointers).
function mentions(fn, known) {
  const result = new Set();
  const walk = (node) => {
    for (const child of node.children) {
      if (child.type === "identifier") {
        if (known.has(child.text) && child.text !== fn.name) {
          result.add(child.text);
        }
      } else if (child.namedChildCount > 0) {
        walk(child);
      }
    }
  };
  walk(fn.body);
  return result;
}

// What moving the functions on rows first..last means: { moved, shared,
// prototypes } (functions in file order, static functions that must lose
// static, static prototype nodes of moved functions), or undefined.
// Node-holding: use it inside the tree's withTree.
function plan(root, first, last) {
  const functions = ts.functions(root);
  const byName = new Map(functions.map((fn) => [fn.name, fn]));
  const uses = new Map(functions.map((fn) => [fn.name, mentions(fn, byName)]));
  const moved = new Set(functions.filter((fn) => fn.startRow <= last && fn.endRow >= first).map((fn) => fn.name));
  if (moved.size === 0) {
    return undefined;
  }
  const users = (name) => [...uses].filter(([, used]) => used.has(name)).map(([user]) => user);
  // Static helpers only the moved functions use follow them.
  let changed = true;
  while (changed) {
    changed = false;
    for (const fn of functions) {
      const who = users(fn.name);
      if (fn.isStatic && !moved.has(fn.name) && who.length > 0 && who.every((user) => moved.has(user))) {
        moved.add(fn.name);
        changed = true;
      }
    }
  }
  const result = { moved: [], shared: [], prototypes: [] };
  for (const fn of functions) {
    const across = users(fn.name).some((user) => moved.has(user) !== moved.has(fn.name));
    if (moved.has(fn.name)) {
      result.moved.push(fn);
    }
    if (fn.isStatic && across) {
      result.shared.push(fn);
    }
  }
  for (const proto of ts.prototypes(root)) {
    if (moved.has(proto.name) && ts.hasStorageClass(proto.node, "static")) {
      result.prototypes.push(proto.node);
    }
  }
  return result;
}

function withoutStatic(chunk) {
  const result = chunk.slice();
  const i = result.findIndex((line) => /^static\s+/.test(line));
  if (i >= 0) {
    result[i] = result[i].replace(/^static\s+/, "");
  }
  return result;
}

// Carries out a plan on lines: { lines (the source left), text (the moved
// functions, one blank line apart), includes (the source's #include lines) }.
function extract(lines, decided) {
  const shared = new Set(decided.shared.map((fn) => fn.name));
  const chunks = [];
  const removals = [];
  for (const fn of decided.moved) {
    const startRow = util.topRow(fn.node);
    const chunk = lines.slice(startRow, fn.endRow + 1);
    chunks.push(shared.has(fn.name) ? withoutStatic(chunk) : chunk);
    removals.push([startRow, fn.endRow]);
  }
  for (const node of decided.prototypes) {
    removals.push([node.startPosition.row, node.endPosition.row]);
  }
  const current = lines.slice();
  // Shared helpers that stay lose their static.
  for (const fn of decided.shared) {
    if (!decided.moved.includes(fn)) {
      current[fn.startRow] = current[fn.startRow].replace(/^static\s+/, "");
    }
  }
  removals.sort((a, b) => b[0] - a[0]);
  for (const [startRow, endRow] of removals) {
    let end = endRow;
    // Keep exactly one blank line between what's left (C-G2).
    if (/^\s*$/.test(current[end + 1] === undefined ? "" : current[end + 1])
      && (startRow === 0 || /^\s*$/.test(current[startRow - 1]))) {
      end++;
    }
    current.splice(startRow, end - startRow + 1);
  }
  while (current.length > 1 && current[current.length - 1] === "") {
    current.pop();
  }
  const text = [];
  chunks.forEach((chunk, i) => {
    if (i > 0) {
      text.push("");
    }
    text.push(...chunk);
  });
  return { lines: current, text, includes: lines.filter((line) => /^\s*#\s*include/.test(line)) };
}

// The target's lines: a new file gets the Epitech header and the source's
// #include lines; an existing one gets the functions appended, and the
// includes it lacks.
function targetLines(existing, root, text, includes, description, year) {
  let lines = existing.slice();
  if (lines.length <= 1 && (lines[0] || "") === "") {
    lines = header.headerLines(header.styles.c, project.name(root), description, year);
    lines.push("");
    lines.push(...includes);
    if (includes.length > 0) {
      lines.push("");
    }
    return lines.concat(text);
  }
  while (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  lines.push("", ...text);
  const appended = lines.slice();
  for (const include of includes) {
    const quoted = include.match(/#\s*include\s*"(.*?)"/);
    if (quoted) {
      lines = util.ensureInclude(lines, quoted[1]);
    } else if (!appended.includes(include)) {
      let last = 0;
      lines.forEach((line, i) => {
        if (/^\s*#\s*include/.test(line)) {
          last = i + 1;
        }
      });
      lines.splice(last, 0, include);
    }
  }
  return lines;
}

// Resolves and checks a move request: { target (absolute), relative } or
// { error }.
function resolveTarget(file, root, target) {
  const absolute = target.startsWith("/") ? target : `${root}/${target}`;
  if (!absolute.endsWith(".c")) {
    return { error: "Move functions to a .c file" };
  }
  if (path.resolve(absolute) === path.resolve(file)) {
    return { error: "That's this file" };
  }
  return { target: path.resolve(absolute), relative: util.relative(absolute, root) || target };
}

// The names a move would take and make non-static, before asking anything:
// { moved, shared } (names) or { error }.
function preview(source, first, last) {
  return ts.withTree(source, (root) => {
    const decided = plan(root, first, last);
    if (!decided) {
      return { error: "Select the functions to move" };
    }
    return { moved: decided.moved.map((fn) => fn.name), shared: decided.shared.map((fn) => fn.name) };
  });
}

// The whole move on lines: { source, target, makefile?, makefileError?,
// moved, relative } or { error }. targetExisting: the target's current lines
// ([] when it doesn't exist); makefileLines: the root Makefile's, or
// undefined.
function move(source, file, root, first, last, target, options = {}) {
  const resolved = resolveTarget(file, root, target);
  if (resolved.error) {
    return resolved;
  }
  const result = ts.withTree(source, (tree) => {
    const decided = plan(tree, first, last);
    if (!decided) {
      return { error: "Select the functions to move" };
    }
    return { ...extract(source.split("\n"), decided), moved: decided.moved.map((fn) => fn.name) };
  });
  if (result.error) {
    return result;
  }
  const year = options.year || String(new Date().getFullYear());
  const out = { source: result.lines, moved: result.moved, relative: resolved.relative, file: resolved.target,
    target: targetLines(options.targetExisting || [], root, result.text, result.includes, options.description, year) };
  if (options.makefileLines) {
    const added = scaffold.addSource(options.makefileLines, resolved.relative);
    if (added.error) {
      out.makefileError = added.error;
    } else if (added.lines !== options.makefileLines) {
      out.makefile = added.lines;
    }
  }
  return out;
}

module.exports = { plan, extract, targetLines, resolveTarget, preview, move };
