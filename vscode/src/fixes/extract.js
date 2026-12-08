// C-F4, C-F1: move the selected statements into a new static function,
// placed above the current one, and call it where they were. Each variable
// the statements use that's declared outside them is moved in (nothing else
// uses it, declared at the top with a literal or no value, no loop around),
// passed as a pointer (an array), by pointer (a struct, its address taken,
// or changed and read afterwards), or by value. A selection running to the
// end of the function keeps its returns. Anything that would change what the
// program does is refused with the reason. A port of
// lua/epitech/fixes/extract.lua, on a source string instead of a buffer.
"use strict";

const ts = require("../ts");
const util = require("../util");

const LOOPS = new Set(["for_statement", "while_statement", "do_statement"]);
const VA_MACROS = new Set(["va_arg", "va_start", "va_end", "va_copy"]);
const KEYWORDS = new Set(["auto", "break", "case", "char", "const", "continue", "default", "do", "double", "else",
  "enum", "extern", "float", "for", "goto", "if", "inline", "int", "long", "register", "restrict", "return", "short",
  "signed", "sizeof", "static", "struct", "switch", "typedef", "union", "unsigned", "void", "volatile", "while", "bool",
  "true", "false"]);
const LITERALS = new Set(["number_literal", "char_literal", "string_literal", "concatenated_string", "null", "true",
  "false"]);

const same = ts.same;
const operator = (node) => node.children.find((child) => !child.isNamed);
const operatorText = (node) => (operator(node) ? operator(node).text : undefined);
const indentOf = (lines, row) => lines[row].match(/^\s*/)[0];
const bytes = (text) => Buffer.byteLength(text, "utf8");

function alone(node, lines) {
  return !/\S/.test(lines[node.startPosition.row].slice(0, node.startPosition.column))
    && !/\S/.test(lines[node.endPosition.row].slice(node.endPosition.column));
}

// A value that's the same wherever it's computed: a literal, -1, {0, 'a'}.
function literal(node) {
  if (LITERALS.has(node.type)) {
    return true;
  }
  if (["unary_expression", "initializer_list", "parenthesized_expression"].includes(node.type)) {
    return node.children.every((child) => !child.isNamed || literal(child));
  }
  return false;
}

// The deepest block (compound statement or case) of fn the rows fall in,
// and its statements on those rows.
function selection(fn, first, last) {
  const inside = (node) => {
    const start = node.startPosition.row;
    const end = node.endPosition.row;
    return node.type === "case_statement" ? start < first && end >= last : start < first && end > last;
  };
  if (!inside(fn.body)) {
    return [];
  }
  let best = fn.body;
  const visit = (node) => {
    for (const child of node.children) {
      if ((child.type === "compound_statement" || child.type === "case_statement") && inside(child)) {
        best = child;
      }
      if (child.namedChildCount > 0) {
        visit(child);
      }
    }
  };
  visit(fn.body);
  const value = best.childForFieldName("value");
  const statements = best.children.filter((child) => child.isNamed && !same(child, value)
    && child.endPosition.row >= first && child.startPosition.row <= last);
  return statements.length > 0 ? [best, statements] : [];
}

// How one use of a variable treats it: "write", "address" or "read", and
// whether a `.` is applied to it.
function useKind(id) {
  let node = id;
  let member = false;
  let first = id.parent;
  while (first && first.type === "parenthesized_expression") {
    first = first.parent;
  }
  const dotted = Boolean(first) && first.type === "field_expression" && operatorText(first) === ".";
  for (;;) {
    const parent = node.parent;
    const type = parent.type;
    if (type === "parenthesized_expression") {
      node = parent;
    } else if (type === "field_expression" && same(parent.childForFieldName("argument"), node)
      && operatorText(parent) === ".") {
      member = true;
      node = parent;
    } else if (type === "subscript_expression" && member && same(parent.childForFieldName("argument"), node)) {
      node = parent;
    } else if (type === "assignment_expression" && same(parent.childForFieldName("left"), node)) {
      return ["write", dotted];
    } else if (type === "update_expression") {
      return ["write", dotted];
    } else if (type === "pointer_expression" && operatorText(parent) === "&") {
      return ["address", dotted];
    } else if (type === "argument_list") {
      const callee = parent.parent.childForFieldName("function");
      return [callee && VA_MACROS.has(callee.text) ? "write" : "read", dotted];
    } else {
      return ["read", dotted];
    }
  }
}

// node's text with some of its descendants replaced ([node, text] pairs).
function rewrite(source, node, replacements) {
  const base = node.startIndex;
  let text = source.slice(node.startIndex, node.endIndex);
  const inner = replacements.filter(([r]) => r.startIndex >= base && r.endIndex <= node.endIndex)
    .sort((a, b) => b[0].startIndex - a[0].startIndex);
  for (const [r, replacement] of inner) {
    text = text.slice(0, r.startIndex - base) + replacement + text.slice(r.endIndex - base);
  }
  return text;
}

const STORAGE = ["static", "register", "extern", "auto", "inline"];
const dropWords = (text, words) => words.reduce((result, word) => result
  .replace(new RegExp(`(?<![A-Za-z0-9_])${word}(?![A-Za-z0-9_])`, "g"), ""), text);

// The type part of a declaration or parameter, without its storage class.
function typePrefix(decl, declarator, source) {
  const first = decl.type === "parameter_declaration" ? declarator : decl.childForFieldName("declarator");
  return dropWords(source.slice(decl.startIndex, first.startIndex), STORAGE).replace(/\s+/g, " ").trim();
}

function declaratorText(declarator, target, replace, source) {
  const text = source.slice(declarator.startIndex, declarator.endIndex);
  return text.slice(0, target.startIndex - declarator.startIndex) + replace
    + text.slice(target.endIndex - declarator.startIndex);
}

const refuse = (reason) => ({ refused: reason });
const contains = (outer, node) => outer.startIndex <= node.startIndex && outer.endIndex >= node.endIndex;

// What extracting rows first..last (0-based) of the tree's source would do:
// undefined when the rows aren't statements of a function body,
// { refused }, or a plan for texts() and apply(). Node-holding: use it
// inside the same withTree.
function plan(root, source, first, last, projectRoot) {
  const lines = source.split("\n");
  let fn;
  for (const candidate of ts.functions(root)) {
    if (candidate.body.startPosition.row < first && candidate.body.endPosition.row > last) {
      fn = candidate;
    }
  }
  if (!fn) {
    return undefined;
  }
  const [block, statements] = selection(fn, first, last);
  if (!block) {
    return undefined;
  }
  if (block.parent.type === "switch_statement") {
    return refuse("select statements inside one case");
  }
  const firstStatement = statements[0];
  const lastStatement = statements[statements.length - 1];
  const spanStart = firstStatement.startIndex;
  const spanEnd = lastStatement.endIndex;
  if (/\S/.test(lines[firstStatement.startPosition.row].slice(0, firstStatement.startPosition.column))
    || /\S/.test(lines[lastStatement.endPosition.row].slice(lastStatement.endPosition.column))) {
    return refuse("the selection shares a line with other code");
  }
  const inSpan = (node) => node.startIndex >= spanStart && node.endIndex <= spanEnd;

  // C-L5: the declarations at the top of the function move all together or
  // stay, so the call never lands among them.
  const leading = [];
  for (const child of fn.body.children) {
    if (child.isNamed && child.type !== "comment") {
      if (child.type !== "declaration") {
        break;
      }
      leading.push(child);
    }
  }
  if (same(block, fn.body)) {
    const taken = leading.filter(inSpan).length;
    if (taken > 0 && (taken < leading.length || !same(firstStatement, leading[0]))) {
      return refuse("select all the declarations at the top of the function, or none");
    }
  }
  if (!statements.some((statement) => statement.type !== "declaration" && statement.type !== "comment")) {
    return refuse("the selection only declares variables");
  }

  let tail = same(block, fn.body);
  for (const child of fn.body.children) {
    if (child.isNamed && child.type !== "comment" && child.startIndex > spanEnd) {
      tail = false;
    }
  }

  // Statements that would change meaning in another function.
  const decls = new Map();
  const add = (declarator, decl) => {
    const id = declarator && ts.declaredName(declarator);
    if (id && id.type === "identifier" && !ts.functionDeclarator(declarator)) {
      if (!decls.has(id.text)) {
        decls.set(id.text, []);
      }
      decls.get(id.text).push({ id, decl, declarator });
    }
  };
  for (const param of fn.params) {
    add(param.childForFieldName("declarator"), param);
  }
  const identifiers = [];
  let returns = false;
  let reason;
  const check = (node) => {
    for (const child of node.children) {
      if (reason) {
        return;
      }
      const type = child.type;
      if (type === "declaration") {
        for (const declarator of child.childrenForFieldName("declarator")) {
          add(declarator.type === "init_declarator" ? declarator.childForFieldName("declarator") : declarator, child);
        }
      } else if (type === "identifier") {
        identifiers.push(child);
      }
      if (child.isNamed && inSpan(child)) {
        if (type === "return_statement") {
          returns = true;
        } else if (type === "goto_statement" || type === "labeled_statement") {
          reason = "goto and labels can't move to another function";
        } else if (type.startsWith("preproc_")) {
          reason = "preprocessor lines can't move to another function";
        } else if (type === "break_statement" || type === "continue_statement") {
          let parent = child.parent;
          let ok = false;
          while (parent && !ok && !same(parent, block)) {
            ok = LOOPS.has(parent.type) || (type === "break_statement" && parent.type === "switch_statement");
            parent = parent.parent;
          }
          if (!ok) {
            reason = `a ${type === "break_statement" ? "break" : "continue"} would leave the selection`;
          }
        }
      }
      if (child.namedChildCount > 0) {
        check(child);
      }
    }
  };
  check(fn.body);
  if (reason) {
    return refuse(reason);
  }
  if (returns && !tail) {
    return refuse("a return would leave the new function instead of this one; select up to the end of the function"
      + " to keep it");
  }

  // The selection runs again when a loop around it does.
  let inLoop = false;
  for (let parent = block; parent && !same(parent, fn.body); parent = parent.parent) {
    inLoop = inLoop || LOOPS.has(parent.type);
  }

  const scopeOf = (entry) => (entry.decl.type === "parameter_declaration" ? fn.body : entry.decl.parent);
  const resolve = (id) => {
    let best;
    for (const entry of decls.get(id.text) || []) {
      const scope = scopeOf(entry);
      if (contains(scope, id) && entry.id.startIndex <= id.startIndex
        && (!best || scope.startIndex >= scopeOf(best).startIndex)) {
        best = entry;
      }
    }
    return best;
  };

  // Each variable used in the selection and declared outside it.
  const variables = new Map();
  const order = [];
  for (const id of identifiers) {
    const entry = resolve(id);
    if (!entry || same(entry.id, id)) {
      continue;
    }
    const name = id.text;
    if (inSpan(entry.decl)) {
      if (id.startIndex > spanEnd) {
        return refuse(`${name} is declared in the selection and used after it`);
      }
      continue;
    }
    let variable = variables.get(entry.id.id);
    if (!variable) {
      variable = { name, entry, uses: [], outside: [] };
      variables.set(entry.id.id, variable);
    }
    if (inSpan(id)) {
      if (variable.uses.length === 0) {
        if (order.some((other) => other.name === name)) {
          return refuse(`two variables named ${name} are used`);
        }
        order.push(variable);
      }
      variable.uses.push(id);
      const [kind, dotted] = useKind(id);
      variable.written = variable.written || kind === "write";
      variable.address = variable.address || kind === "address";
      variable.dotted = variable.dotted || dotted;
      let up = id.parent;
      while (up && up.type === "parenthesized_expression") {
        up = up.parent;
      }
      variable.sized = variable.sized || (Boolean(up) && up.type === "sizeof_expression");
    } else {
      variable.outside.push(id);
    }
  }

  let typedefs;
  const params = [];
  const moved = [];
  const replacements = [];
  for (const variable of order) {
    const { entry, name } = variable;
    const liveAfter = inLoop || variable.outside.some((id) => id.startIndex > spanEnd);
    const decl = entry.decl;
    const declarators = decl.type === "declaration" ? decl.childrenForFieldName("declarator") : [];
    const value = declarators[0] && declarators[0].type === "init_declarator" && declarators[0].childForFieldName("value");
    const prefix = typePrefix(decl, entry.declarator, source);
    if (prefix.includes("{")) {
      return refuse(`${name} has a type without a name`);
    }
    const array = entry.id.parent.type === "array_declarator" && decl.type === "declaration";
    typedefs = typedefs || ts.typedefs(projectRoot, root);
    const type = decl.childForFieldName("type");
    let struct = same(entry.id.parent, decl)
      || (entry.id.parent.type === "init_declarator" && same(entry.id.parent.parent, decl));
    struct = struct && Boolean(type) && (type.type === "struct_specifier" || type.type === "union_specifier"
      || (type.type === "type_identifier" && (typedefs[type.text] === "struct" || typedefs[type.text] === "union")));
    if (!inLoop && variable.outside.length === 0 && leading.some((d) => same(d, decl)) && declarators.length === 1
      && (!value || literal(value)) && alone(decl, lines)) {
      moved.push(decl);
    } else if (array) {
      if (entry.id.parent.parent.type === "array_declarator") {
        return refuse(`${name} is an array of arrays`);
      } else if (variable.sized) {
        return refuse(`sizeof ${name} would measure a pointer in the new function`);
      } else if (variable.address) {
        return refuse(`the address of the array ${name} is taken`);
      }
      params.push({ name, argument: name,
        text: `${prefix} ${declaratorText(entry.declarator, entry.id.parent, "*" + name, source)}` });
    } else if (struct || variable.dotted || variable.address || (variable.written && liveAfter)) {
      if (ts.hasStorageClass(decl, "register")) {
        return refuse(`${name} is a register variable, which has no address`);
      }
      params.push({ name, argument: "&" + name,
        text: `${prefix} ${declaratorText(entry.declarator, entry.id, "*" + name, source)}` });
      for (const id of variable.uses) {
        const parent = id.parent;
        const type_ = parent.type;
        if (type_ === "field_expression" && same(parent.childForFieldName("argument"), id)) {
          if (operatorText(parent) === ".") {
            replacements.push([operator(parent), "->"]);
          } else {
            replacements.push([id, `(*${name})`]);
          }
        } else if (type_ === "pointer_expression" && operatorText(parent) === "&") {
          replacements.push([parent, name]);
        } else if ((type_ === "subscript_expression" && same(parent.childForFieldName("argument"), id))
          || (type_ === "call_expression" && same(parent.childForFieldName("function"), id))
          || type_ === "update_expression") {
          replacements.push([id, `(*${name})`]);
        } else {
          replacements.push([id, `*${name}`]);
        }
      }
    } else {
      params.push({ name, argument: name, text: `${prefix} ${entry.declarator.text}` });
    }
  }
  moved.sort((a, b) => a.startIndex - b.startIndex);
  if (params.length > 4) {
    return refuse(`the new function would take ${params.length} parameters (C-F5 allows 4)`);
  }

  let returnType = "void";
  if (tail && returns) {
    returnType = dropWords(source.slice(fn.node.startIndex, fn.declarator.startIndex), ["static", "inline", "extern"])
      .replace(/\s+/g, " ").trim();
    if (returnType.includes("(")) {
      return refuse("the function returns a function pointer, whose type can't be copied");
    }
  }
  const locals = new Set();
  for (const [name, entries] of decls) {
    if (entries.some((entry) => inSpan(entry.decl))) {
      locals.add(name);
    }
  }
  return { fn, statements, params, moved, leading, replacements, returnType,
    returnsValue: returnType !== "void" && returnType !== "", locals, source, lines, root, projectRoot };
}

// Statement text re-indented for the new function's body (4 spaces).
function bodyLines(text, baseIndent) {
  const result = [];
  text.split("\n").forEach((line, i) => {
    if (i > 0 && line.startsWith(baseIndent)) {
      line = line.slice(baseIndent.length);
    }
    if (/\S/.test(line)) {
      result.push("    " + line);
    }
  });
  return result;
}

// The new function's lines and the call's, for a plan and a name.
function texts(decided, name, formatOptions) {
  const { source, lines } = decided;
  const declarations = [];
  const statements = [];
  for (const decl of decided.moved) {
    declarations.push(...bodyLines(decl.text, indentOf(lines, decl.startPosition.row)));
  }
  let takingDeclarations = true;
  for (const statement of decided.statements) {
    const text = bodyLines(rewrite(source, statement, decided.replacements), indentOf(lines,
      statement.startPosition.row));
    if (takingDeclarations && statement.type === "declaration") {
      declarations.push(...text);
    } else {
      takingDeclarations = false;
      statements.push(...text);
    }
  }
  const params = decided.params.length === 0 ? "void" : decided.params.map((param) => param.text).join(", ");
  const returnType = decided.returnType;
  const signature = `static ${returnType}${returnType.endsWith("*") ? "" : " "}${name}(${params})`;
  const fn = [signature, "{", ...declarations, ...(declarations.length > 0 ? [""] : []), ...statements, "}"];

  let call = `${name}(${decided.params.map((param) => param.argument).join(", ")});`;
  if (decided.returnsValue) {
    call = "return " + call;
  }
  const indent = indentOf(lines, decided.statements[0].startPosition.row);
  let callLines = [indent + call];
  if (bytes(callLines[0]) > 79) {
    // C-F3: let the formatter wrap it, inside as many blocks as it's deep.
    const depth = Math.max(Math.floor(indent.length / 4), 1);
    const wrapper = ["void epitech_extract(void)", "{"];
    for (let level = 1; level <= depth - 1; level++) {
      wrapper.push("    ".repeat(level - 1) + "    {");
    }
    wrapper.push(indent + call);
    for (let level = depth - 1; level >= 1; level--) {
      wrapper.push("    ".repeat(level - 1) + "    }");
    }
    wrapper.push("}");
    const formatted = util.formatLines(wrapper, formatOptions);
    const inner = formatted.slice(depth + 1, formatted.length - depth);
    if (inner.length > 0 && inner[0].startsWith(indent + (decided.returnsValue ? "return " : "") + name)) {
      callLines = inner;
    }
  }
  return [util.formatLines(fn, formatOptions), callLines];
}

// Why name can't be the new function's, or undefined.
function checkName(decided, name) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) {
    return "use snake_case (C-F2, C-V1)";
  }
  if (KEYWORDS.has(name)) {
    return `${name} is a C keyword`;
  }
  if (decided.locals.has(name) || decided.params.some((param) => param.name === name)) {
    return `${name} is a variable here`;
  }
  if (ts.functions(decided.root).some((fn) => fn.name === name)
    || ts.prototypes(decided.root).some((proto) => proto.name === name)) {
    return `${name} already exists`;
  }
  if (decided.projectRoot && Object.hasOwn(ts.projectFunctions(decided.projectRoot), name)) {
    return `${name} already exists in the project`;
  }
  return undefined;
}

// A name for the new function when nobody can type one (the language
// server): <function>_part, numbered when taken.
function defaultName(decided) {
  const base = `${decided.fn.name.slice(0, 40)}_part`;
  for (let i = 1; i < 100; i++) {
    const name = i === 1 ? base : `${base}${i}`;
    if (!checkName(decided, name)) {
      return name;
    }
  }
  return undefined;
}

// The source's lines after extracting into a function called name.
function apply(decided, name, formatOptions) {
  const [fnLines, callLines] = texts(decided, name, formatOptions);
  const result = decided.lines.slice();
  const first = decided.statements[0].startPosition.row;
  const last = decided.statements[decided.statements.length - 1].endPosition.row;
  result.splice(first, last - first + 1, ...callLines);

  // Moved declarations leave the top of the function, with the C-L6 blank
  // line when none is left.
  const remaining = decided.leading.length - decided.moved.length;
  for (let i = decided.moved.length - 1; i >= 0; i--) {
    const decl = decided.moved[i];
    const startRow = decl.startPosition.row;
    const endRow = decl.endPosition.row;
    let deleteTo = endRow + 1;
    const next = decided.lines[endRow + 1];
    if (remaining === 0 && same(decl, decided.leading[decided.leading.length - 1]) && next !== undefined
      && /^\s*$/.test(next)) {
      deleteTo = endRow + 2;
    }
    result.splice(startRow, deleteTo - startRow);
  }

  // Above the function and the comment right above it (C-G2).
  let insertAt = decided.fn.startRow;
  let previous = decided.fn.node.previousNamedSibling;
  while (previous && previous.type === "comment" && previous.endPosition.row === insertAt - 1) {
    insertAt = previous.startPosition.row;
    previous = previous.previousNamedSibling;
  }
  result.splice(insertAt, 0, ...fnLines, "");
  return result;
}

// Rows first..last from a range whose end may sit at column 0 of the line
// after the selection.
function rows(range) {
  let last = range.end;
  if (last > range.start && range.endCharacter === 0) {
    last--;
  }
  return [range.start, last];
}

// Only on a real selection (range.empty false): the cursor alone would
// offer it on every line.
function actions(ctx) {
  if (ctx.range.empty !== false) {
    return [];
  }
  const [first, last] = rows(ctx.range);
  const decided = plan(ctx.root, ctx.source, first, last, ctx.projectRoot);
  if (!decided) {
    return [];
  }
  const title = decided.refused ? `Can't extract to a function: ${decided.refused}` : "Extract to a function… (C-F4)";
  return [{ title, rule: "C-F4", kind: "refactor.extract", disabled: decided.refused,
    command: { name: "epitech.extract", arguments: [first, last] } }];
}

// The whole extraction on a source: { lines, name } or { error }. name
// undefined picks defaultName.
function extract(source, first, last, name, projectRoot, formatOptions) {
  return ts.withTree(source, (root) => {
    const decided = plan(root, source, first, last, projectRoot);
    if (!decided) {
      return { error: "Select whole statements inside a function to extract them" };
    }
    if (decided.refused) {
      return { error: `Can't extract to a function: ${decided.refused}` };
    }
    const chosen = name || defaultName(decided);
    const problem = chosen ? checkName(decided, chosen) : "no free name";
    if (problem) {
      return { error: `Can't name it ${chosen}: ${problem}` };
    }
    return { lines: apply(decided, chosen, formatOptions), name: chosen };
  });
}

// Whether name would do, for an input box: undefined or the reason.
function validateName(source, first, last, name, projectRoot) {
  return ts.withTree(source, (root) => {
    const decided = plan(root, source, first, last, projectRoot);
    return decided && !decided.refused ? checkName(decided, name) : undefined;
  });
}

module.exports = { id: "extract", rules: ["C-F4"], plan, texts, checkName, defaultName, apply, actions, extract,
  validateName };
