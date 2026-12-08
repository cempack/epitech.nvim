// A call to a libmy function the project doesn't have yet (my_strdup(…)
// with no lib/my/my_strdup.c): the action copies it into lib/my, with the
// functions it calls, and includes my.h. A port of lua/epitech/fixes/lib.lua.
"use strict";

const path = require("path");
const lib = require("../lib");
const scaffold = require("../scaffold");
const ts = require("../ts");
const util = require("../util");

const touches = (node, range) => node.endPosition.row >= range.start && node.startPosition.row <= range.end;

// The libmy functions called on the range's rows.
function calls(root, range) {
  const found = new Set();
  const catalog = scaffold.catalog();
  const walk = (node) => {
    if (!touches(node, range)) {
      return;
    }
    if (node.type === "call_expression") {
      const fn = node.childForFieldName("function");
      if (fn && fn.type === "identifier" && Object.hasOwn(catalog, fn.text)) {
        found.add(fn.text);
      }
    }
    node.children.forEach(walk);
  };
  walk(root);
  return [...found];
}

function actions(ctx) {
  if (!ctx.projectRoot) {
    return [];
  }
  const found = calls(ctx.root, ctx.range);
  if (found.length === 0) {
    return [];
  }
  const defined = new Set(ts.functions(ctx.root).map((fn) => fn.name));
  return found.filter((name) => !defined.has(name) && lib.missing(ctx.projectRoot, [name]).includes(name))
    .map((name) => ({ title: `Add ${name} to lib/my`, rule: undefined, command: { name: "epitech.lib",
      arguments: [name] } }))
    .sort((a, b) => (a.title < b.title ? -1 : 1));
}

// lib.relative_from: path (from the root) as seen from dir (from the root).
function relativeFrom(dir, file) {
  const from = dir.split("/").filter(Boolean);
  const to = file.split("/").filter(Boolean);
  let i = 0;
  while (i < from.length && i + 1 < to.length && from[i] === to[i]) {
    i++;
  }
  return "../".repeat(from.length - i) + to.slice(i).join("/");
}

// How file includes the project's my.h: through the build's -I directories,
// else a path; lib/my is built by its own Makefile, which passes no -I.
function includePath(root, file) {
  const relative = util.relative(file, root) || path.basename(file);
  const dir = relative.includes("/") ? path.posix.dirname(relative) : "";
  if (dir === "lib" || dir.startsWith("lib/")) {
    return relativeFrom(dir, lib.headerPath(root));
  }
  return util.includeName(root, file, path.join(root, lib.headerPath(root)));
}

// Adds name to lib/my (on disk), and returns the source's lines with
// #include "…/my.h" unless it includes a my.h already.
function addTo(lines, file, root, name, formatOptions) {
  const result = lib.add(root, [name], formatOptions);
  const included = lines.some((line) => /^\s*#\s*include\s*"[^"]*my\.h"/.test(line));
  return { ...result, lines: included ? lines : util.ensureInclude(lines, includePath(root, file)) };
}

module.exports = { id: "lib", rules: [], calls, actions, includePath, addTo };
