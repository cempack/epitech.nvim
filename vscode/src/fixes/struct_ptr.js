// C-F7: pass a struct by pointer instead of by copy. The parameter becomes
// `T const *x`, `x.f` becomes `x->f`, other uses of x become `*x`, the
// prototypes follow, and call sites get `&`. A function that modifies its
// copy, takes the address of (a member of) it, or is stored as a function
// pointer gets a hint instead. Call sites come from `git grep`; the ones that
// can't take `&` are listed for a manual fix. A port of
// lua/epitech/fixes/struct_ptr.lua.
"use strict";

const path = require("path");
const { spawnSync } = require("child_process");
const project = require("../project");
const ts = require("../ts");
const util = require("../util");
const { nodeEdit, point } = require("./edits");

const same = ts.same;

function structTypedefs(projectRoot, root) {
  const result = new Set();
  for (const [name, kind] of Object.entries(ts.typedefs(projectRoot, root))) {
    if (kind === "struct") {
      result.add(name);
    }
  }
  return result;
}

function scanArrayFields(node, into) {
  for (const child of node.children) {
    if (child.type === "field_declaration") {
      for (const declarator of child.childrenForFieldName("declarator")) {
        let walk = declarator;
        while (walk && walk.type !== "field_identifier") {
          if (walk.type === "array_declarator") {
            const name = ts.declaredName(declarator);
            if (name) {
              into.add(name.text);
            }
            break;
          }
          walk = walk.childForFieldName("declarator") || walk.namedChild(0);
        }
      }
    }
    if (child.type !== "function_definition" && child.namedChildCount > 0) {
      scanArrayFields(child, into);
    }
  }
  return into;
}

const arrayFieldCache = new Map();

// The struct members declared as arrays, in the project's headers and root.
function arrayFields(projectRoot, root, read) {
  const result = new Set();
  for (const file of projectRoot ? project.files(projectRoot, ["*.h"]) || [] : []) {
    const full = path.join(projectRoot, file);
    const source = ((read && read(full)) || util.readLines(full)).join("\n");
    if (!arrayFieldCache.has(source)) {
      arrayFieldCache.set(source, [...ts.withTree(source, (tree) => scanArrayFields(tree, new Set()))]);
    }
    arrayFieldCache.get(source).forEach((name) => result.add(name));
  }
  if (root) {
    scanArrayFields(root, result);
  }
  return result;
}

function isStructParam(param, typedefs) {
  const type = param.childForFieldName("type");
  const declarator = param.childForFieldName("declarator");
  if (!type || !declarator || declarator.type !== "identifier") {
    return false;
  }
  return type.type === "struct_specifier" || (type.type === "type_identifier" && typedefs.has(type.text));
}

function operatorOf(node) {
  return node.children.find((child) => !child.isNamed);
}

// How the body uses parameter `name`: the edits that switch it to a
// pointer, or a reason not to.
function bodyEdits(fn, name, arrays) {
  const edits = [];
  let reason;
  const chain = (node) => {
    let parent = node.parent;
    while (parent && (parent.type === "parenthesized_expression"
      || (parent.type === "field_expression" && same(parent.childForFieldName("argument"), node))
      || (parent.type === "subscript_expression" && same(parent.childForFieldName("argument"), node)))) {
      node = parent;
      parent = parent.parent;
    }
    return [node, parent];
  };
  const write = (node) => {
    const [top, parent] = chain(node);
    return Boolean(parent) && (parent.type === "update_expression"
      || (parent.type === "assignment_expression" && same(parent.childForFieldName("left"), top)));
  };
  const address = (node) => {
    const [top, parent] = chain(node);
    return !same(top, node) && Boolean(parent) && parent.type === "pointer_expression"
      && operatorOf(parent) && operatorOf(parent).text === "&";
  };
  const arrayMember = (node) => {
    let [top] = chain(node);
    while (top.type === "parenthesized_expression") {
      top = top.namedChild(0);
    }
    const field = top.type === "field_expression" && top.childForFieldName("field");
    return Boolean(field) && arrays.has(field.text);
  };
  const walk = (node) => {
    for (const child of node.children) {
      if (reason) {
        return;
      }
      const type = child.type;
      if (type === "declaration" || type === "parameter_declaration") {
        for (const declarator of child.childrenForFieldName("declarator")) {
          const id = ts.declaredName(declarator);
          if (id && id.text === name) {
            reason = `another variable named ${name} hides it`;
          }
        }
        walk(child);
      } else if (type === "call_expression" && child.childForFieldName("function").text === fn.name) {
        reason = "the function calls itself";
      } else if (type === "identifier" && child.text === name) {
        const parent = child.parent;
        if (write(child)) {
          reason = `the function modifies its copy of ${name}, which a pointer would make the caller's`;
        } else if (address(child)) {
          reason = `the address of a member of ${name} is taken, and what's done with it can't be checked`;
        } else if (arrayMember(child)) {
          reason = `an array member of ${name} is used as a pointer, which could write to the caller's struct`;
        } else if (parent.type === "field_expression" && same(parent.childForFieldName("argument"), child)) {
          const token = operatorOf(parent);
          if (token && token.text === ".") {
            edits.push(nodeEdit(token, "->"));
          }
        } else if (parent.type === "pointer_expression" && operatorOf(parent) && operatorOf(parent).text === "&") {
          reason = `the address of ${name} is taken, and what's done with it can't be checked`;
        } else {
          edits.push(nodeEdit(child, "*" + name));
        }
      } else if (child.namedChildCount > 0) {
        walk(child);
      }
    }
  };
  walk(fn.body);
  return { edits, reason };
}

// `point_t p` as `point_t const *p`.
function pointerText(param) {
  const type = param.childForFieldName("type");
  const declarator = param.childForFieldName("declarator");
  return `${type.text} const *${declarator ? declarator.text : ""}`;
}

// Struct parameters passed by value: { fn, param, index (1-based), name,
// edits } or { fn, param, index, name, refused }.
function candidates(root, typedefs, pointer, arrays) {
  const result = [];
  for (const fn of ts.functions(root)) {
    fn.params.forEach((param, i) => {
      if (!isStructParam(param, typedefs)) {
        return;
      }
      const name = param.childForFieldName("declarator").text;
      const found = bodyEdits(fn, name, arrays || new Set());
      let reason = found.reason;
      if (!reason && pointer && pointer(fn)) {
        reason = `${fn.name} is used as a function pointer, whose type sets its parameters`;
      }
      const candidate = { fn, param, index: i + 1, name };
      if (reason) {
        candidate.refused = reason;
      } else {
        candidate.edits = [nodeEdit(param, pointerText(param)), ...found.edits];
      }
      result.push(candidate);
    });
  }
  return result;
}

function nthParam(declarator, index) {
  const params = declarator.childForFieldName("parameters").children
    .filter((child) => child.type === "parameter_declaration");
  return params[index - 1];
}

function nthArgument(call, index) {
  const args = call.childForFieldName("arguments").children
    .filter((child) => child.isNamed && child.type !== "comment");
  return args[index - 1];
}

const LVALUES = new Set(["identifier", "field_expression", "subscript_expression"]);

// The edits and manual entries for the uses of function `name` in a source.
function callSiteEdits(file, source, name, index) {
  return ts.withTree(source, (root) => {
    const edits = [];
    const manual = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.type === "identifier" && child.text === name) {
          const parent = child.parent;
          const { row, column } = child.startPosition;
          if (parent.type === "call_expression" && same(parent.childForFieldName("function"), child)) {
            const argument = nthArgument(parent, index);
            if (argument && LVALUES.has(argument.type)) {
              const at = argument.startPosition;
              edits.push({ start: point(at.row, at.column), end: point(at.row, at.column), newText: "&" });
            } else if (argument && argument.type === "pointer_expression" && operatorOf(argument)
              && operatorOf(argument).text === "*") {
              edits.push(nodeEdit(argument.child(0), ""));
            } else {
              manual.push({ file, line: row, column, text: "pass a pointer here: the argument isn't a variable" });
            }
          } else if (parent.type !== "function_declarator") {
            manual.push({ file, line: row, column, text: `check this use: ${name} now takes a pointer` });
          }
        } else if (child.namedChildCount > 0) {
          walk(child);
        }
      }
    };
    walk(root);
    return { edits, manual };
  });
}

// The .c files mentioning name (git grep), absolute.
function grepSites(projectRoot, name) {
  const result = spawnSync("git", ["grep", "-l", "-w", "-F", "--untracked", "-e", name, "--", "*.c"],
    { cwd: projectRoot, encoding: "utf8" });
  return (result.stdout || "").split("\n").filter(Boolean).map((file) => path.join(projectRoot, file));
}

function candidatesOf(root, file, projectRoot, read) {
  return candidates(root, structTypedefs(projectRoot, root), ts.pointerUses(projectRoot, file, root),
    arrayFields(projectRoot, root, read));
}

// The conversion of the parameter at index of the function whose name is on
// row: { name, changes: { file: edits }, manual: [{ file, line, column,
// text }] }, or undefined when there's nothing to convert anymore. read(file)
// gives an open editor's lines.
function convert(source, file, projectRoot, row, index, read = undefined) {
  const own = path.resolve(file);
  const readSource = (other) => ((read && read(other)) || util.readLines(other)).join("\n");
  const found = ts.withTree(source, (root) => {
    const candidate = candidatesOf(root, file, projectRoot, read)
      .find((c) => c.fn.signatureRow === row && c.index === index && !c.refused);
    if (!candidate) {
      return undefined;
    }
    const edits = candidate.edits.slice();
    for (const proto of ts.prototypes(root)) {
      const param = proto.name === candidate.fn.name && nthParam(proto.declarator, index);
      if (param) {
        edits.push(nodeEdit(param, pointerText(param)));
      }
    }
    return { name: candidate.name, fnName: candidate.fn.name, edits };
  });
  if (!found) {
    return undefined;
  }
  const changes = { [own]: found.edits };
  const manual = [];
  for (const header of projectRoot ? project.files(projectRoot, ["*.h"]) || [] : []) {
    const full = path.join(projectRoot, header);
    const headerEdits = ts.withTree(readSource(full), (root) => ts.prototypes(root).flatMap((proto) => {
      const param = proto.name === found.fnName && nthParam(proto.declarator, index);
      return param ? [nodeEdit(param, pointerText(param))] : [];
    }));
    if (headerEdits.length > 0) {
      changes[full] = (changes[full] || []).concat(headerEdits);
    }
  }
  for (const site of projectRoot ? grepSites(projectRoot, found.fnName) : [own]) {
    const full = path.resolve(site);
    const sites = callSiteEdits(full, full === own ? source : readSource(full), found.fnName, index);
    if (sites.edits.length > 0) {
      changes[full] = (changes[full] || []).concat(sites.edits);
    }
    manual.push(...sites.manual);
  }
  return { name: found.name, changes, manual };
}

const touches = (node, range) => node.endPosition.row >= range.start && node.startPosition.row <= range.end;

function actions(ctx) {
  return candidatesOf(ctx.root, ctx.file, ctx.projectRoot)
    .filter((candidate) => !candidate.refused && touches(candidate.param, ctx.range))
    .map((candidate) => ({ title: `Pass ${candidate.name} by pointer (C-F7)`, rule: "C-F7",
      command: { name: "epitech.structPtr", arguments: [candidate.fn.signatureRow, candidate.index] } }));
}

function hints(ctx) {
  return candidatesOf(ctx.root, ctx.file, ctx.projectRoot).filter((candidate) => candidate.refused)
    .map((candidate) => ({ line: candidate.param.startPosition.row, column: candidate.param.startPosition.column,
      endLine: candidate.param.endPosition.row, endColumn: candidate.param.endPosition.column,
      message: `C-F7 no automatic fix: ${candidate.refused}`, code: "C-F7" }));
}

module.exports = { id: "struct_ptr", rules: ["C-F7"], candidates, convert, actions, hints };
