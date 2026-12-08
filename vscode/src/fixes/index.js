// The fixes behind the light bulb: each module's actions(ctx) returns
// { title, rule, kind?, edits, otherFiles? } (edits for this file,
// otherFiles { absolute path: edits }), and hints(ctx) explains where no
// fix is offered. Like lua/epitech/fixes/init.lua, an action whose result
// passes 79 columns gets the formatter's wrapping.
"use strict";

const ts = require("../ts");
const { wrapped } = require("./edits");

const MODULES = [require("./macro"), require("./static"), require("./const"), require("./void"), require("./decl"),
  require("./one_stmt"), require("./switch"), require("./move_header"),
  require("./lib"), require("./struct_ptr"), require("./extract")];

// The actions for rows range.start..range.end of source. ctx: { file,
// projectRoot, staticUsed, formatOptions }.
function actions(source, range, ctx = {}) {
  const lines = source.split("\n");
  return ts.withTree(source, (root) => {
    const full = { ...ctx, root, source, lines, range };
    return MODULES.flatMap((module) => module.actions(full)).map((action) => ({
      ...action,
      kind: action.kind || "quickfix",
      edits: action.otherFiles || action.command ? action.edits : wrapped(lines, action.edits, ctx.formatOptions),
    }));
  });
}

// The hints of the fix modules: why a fix isn't offered (kept even where
// Banana reports), and guesses like C-H1's, marked keep: false, which
// hints.dedup drops where Banana reports the same code. ctx: { file,
// projectRoot }.
function hints(source, ctx = {}) {
  return ts.withTree(source, (root) => hintsOf(root, source, ctx));
}

// The same on a tree already parsed.
function hintsOf(root, source, ctx = {}) {
  const full = { ...ctx, root, source, lines: source.split("\n") };
  return MODULES.filter((module) => module.hints).flatMap((module) => module.hints(full))
    .map((hint) => ({ ...hint, keep: hint.keep !== false }));
}

module.exports = { MODULES, actions, hints, hintsOf };
