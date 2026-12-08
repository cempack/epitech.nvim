// C-H1: types, struct, enum and union declarations, macros and non-static
// prototypes belong in a header. In a .c file they get a hint and the
// action "Move to include/x.h": into the header's guard, before its first
// prototype (types come before the prototypes using them), with the
// #include added to the .c. A static function's prototype can't go in a
// header: the action moves the definition above its first use and deletes
// the prototype. A port of lua/epitech/fixes/move_header.lua.
"use strict";

const path = require("path");
const fs = require("fs");
const header = require("../header");
const project = require("../project");
const state = require("../state");
const ts = require("../ts");
const util = require("../util");
const { indentPreprocessor } = require("../format");
const { lineEdit, point } = require("./edits");

const MOVABLE = { type_definition: "type", struct_specifier: "type", enum_specifier: "type",
  union_specifier: "type", preproc_def: "macro", preproc_function_def: "macro" };

// The top-level items that belong in a header: { node, kind ("type",
// "macro", "prototype", "static_prototype"), name }.
function items(root) {
  const prototypes = new Map(ts.prototypes(root).map((proto) => [proto.node.id, proto]));
  const result = [];
  for (const child of root.children) {
    const kind = MOVABLE[child.type];
    const proto = prototypes.get(child.id);
    if (kind) {
      result.push({ node: child, kind });
    } else if (proto && proto.node.parent && proto.node.parent.id === root.id) {
      result.push({ node: child, kind: ts.hasStorageClass(child, "static") ? "static_prototype" : "prototype",
        name: proto.name });
    }
  }
  return result;
}

// The header items move to without asking: include/<basename>.h, else the
// remembered project header.
function target(root, file) {
  const own = path.join(root, "include", path.basename(file).replace(/\.[^.]*$/, "") + ".h");
  if (fs.existsSync(own)) {
    return own;
  }
  const remembered = state.get(root).header;
  return remembered && fs.existsSync(path.join(root, remembered)) ? path.join(root, remembered) : undefined;
}

// The first and last rows a node covers (a directive ends at column 0 of the
// next row).
function rows(node) {
  let endRow = node.endPosition.row;
  if (node.endPosition.column === 0 && endRow > node.startPosition.row) {
    endRow--;
  }
  return [node.startPosition.row, endRow];
}

const blank = (line) => line !== undefined && /^\s*$/.test(line);

// Whole rows an item covers, with the blank line after it when it sits
// between blank lines.
function itemRows(node, lines) {
  let [startRow, endRow] = rows(node);
  if (blank(lines[endRow + 1]) && (startRow === 0 || blank(lines[startRow - 1]))) {
    endRow++;
  }
  return [startRow, endRow];
}

// Whether a node shares its first or last row with other code.
function sharesLine(node, lines) {
  const { row: startRow, column: startCol } = node.startPosition;
  const { row: endRow } = node.endPosition;
  let endCol = node.endPosition.column;
  // A `;` right after the closing brace (struct point {...};) is part of
  // the item: it goes with the rows the fix moves.
  const semi = node.nextSibling;
  if (semi && semi.type === ";" && semi.startPosition.row === endRow && semi.startPosition.column === endCol) {
    endCol = semi.endPosition.column;
  }
  const before = !/^\s*$/.test((lines[startRow] || "").slice(0, startCol));
  if (endCol === 0 && endRow > startRow) {
    return before;
  }
  return before || !/^\s*$/.test((lines[endRow] || "").slice(endCol));
}

function definitionAndFirstUse(root, name, prototype) {
  let definition;
  let firstUse;
  const uses = (node) => node.children.some((c) => (c.type === "identifier" && c.text === name)
    || (c.namedChildCount > 0 && uses(c)));
  for (const child of root.children) {
    const fn = child.type === "function_definition" && ts.describe(child);
    if (fn && fn.name === name) {
      definition = child;
    } else if (!firstUse && child.id !== prototype.id && uses(child)) {
      firstUse = child;
    }
  }
  return [definition, firstUse];
}

// The edits for a static prototype: delete it, and move the definition
// (with its comment) above its first use when it comes after it.
function staticEdits(root, lines, item) {
  const [definition, firstUse] = definitionAndFirstUse(root, item.name, item.node);
  if (!definition || sharesLine(item.node, lines) || sharesLine(definition, lines)
    || (firstUse && sharesLine(firstUse, lines))) {
    return undefined;
  }
  const [protoStart, protoEnd] = itemRows(item.node, lines);
  const edits = [lineEdit(protoStart, protoEnd + 1, "")];
  if (!firstUse || firstUse.startPosition.row > definition.startPosition.row) {
    return { edits, title: "Remove the static prototype (C-H1)" };
  }
  const startRow = util.topRow(definition);
  const endRow = definition.endPosition.row;
  const moved = lines.slice(startRow, endRow + 1);
  let removeStart = startRow;
  if (removeStart > 0 && blank(lines[removeStart - 1])) {
    removeStart--;
  }
  edits.push(lineEdit(removeStart, endRow + 1, ""));
  const useRow = util.topRow(firstUse);
  edits.push({ start: point(useRow), end: point(useRow), newText: moved.join("\n") + "\n\n" });
  return { edits, title: "Move the definition above its first use (C-H1)" };
}

// The header's lines with lines inserted: before its first prototype, else
// before the guard's #endif. A missing or empty header gets created.
function insert(headerFile, current, lines) {
  if (util.isEmpty(current)) {
    const root = project.root(headerFile);
    const name = project.name(root);
    current = header.newHeaderFile(headerFile, name, `Declarations for ${name}`, String(new Date().getFullYear()));
  }
  let at = ts.withTree(current.join("\n"), (tree) => {
    const first = ts.prototypes(tree)[0];
    return first ? first.node.startPosition.row : undefined;
  });
  if (at === undefined) {
    const guard = util.guardRows(current);
    at = guard ? guard[2] - 1 : current.length;
  }
  const block = lines.slice();
  if (at > 0 && !blank(current[at - 1])) {
    block.unshift("");
  }
  if (current[at] !== undefined && !blank(current[at])) {
    block.push("");
  }
  return indentPreprocessor([...current.slice(0, at), ...block, ...current.slice(at)]);
}

// Moving the item on row of a .c file into headerFile: { source, header }
// (the new lines of both), or undefined when there's nothing to move there.
function move(source, file, row, headerFile, headerLines) {
  const lines = source.split("\n");
  const found = ts.withTree(source, (root) => {
    const item = items(root).find((candidate) => candidate.node.startPosition.row === row
      && candidate.kind !== "static_prototype");
    if (!item || sharesLine(item.node, lines)) {
      return undefined;
    }
    return { rows: rows(item.node), remove: itemRows(item.node, lines) };
  });
  if (!found) {
    return undefined;
  }
  // Directives get their C-G3 indentation in the header; code keeps its own.
  const moved = lines.slice(found.rows[0], found.rows[1] + 1)
    .map((line) => (/^\s*#/.test(line) ? line.replace(/^\s+/, "") : line));
  const newHeader = insert(headerFile, headerLines, moved);
  let newSource = [...lines.slice(0, found.remove[0]), ...lines.slice(found.remove[1] + 1)];
  const root = project.root(file);
  newSource = util.ensureInclude(newSource, util.includeName(root, file, headerFile));
  return { source: newSource, header: newHeader };
}

const touches = (node, range) => node.endPosition.row >= range.start && node.startPosition.row <= range.end;

function actions(ctx) {
  if (!/\.c$/.test(ctx.file || "")) {
    return [];
  }
  const known = ctx.projectRoot && target(ctx.projectRoot, ctx.file);
  const title = known ? `Move to ${util.relative(known, ctx.projectRoot) || known} (C-H1)`
    : "Move to the project header… (C-H1)";
  const result = [];
  for (const item of items(ctx.root)) {
    if (!touches(item.node, ctx.range) || sharesLine(item.node, ctx.lines)) {
      continue;
    }
    if (item.kind === "static_prototype") {
      const found = staticEdits(ctx.root, ctx.lines, item);
      if (found) {
        result.push({ title: found.title, rule: "C-H1", edits: found.edits });
      }
    } else {
      result.push({ title, rule: "C-H1", command: { name: "epitech.moveToHeader",
        arguments: [item.node.startPosition.row] } });
    }
  }
  return result;
}

// The C-H1 hints: guesses like any hint, so Banana's C-H1 on the same line
// replaces them (keep: false).
function hints(ctx) {
  if (!/\.c$/.test(ctx.file || "")) {
    return [];
  }
  return items(ctx.root).map((item) => {
    const { row, column } = item.node.startPosition;
    let message = item.kind === "static_prototype" ? "C-H1 define this static function before its first use instead"
      : "C-H1 belongs in a header";
    if (sharesLine(item.node, ctx.lines)) {
      message += " (no automatic fix: it shares its line with other code)";
    }
    return { line: row, column, endLine: row,
      endColumn: Math.min(item.node.endPosition.column, (ctx.lines[row] || "").length),
      message, code: "C-H1", keep: false };
  });
}

module.exports = { id: "move_header", rules: ["C-H1"], items, target, insert, move, actions, hints };
