#!/usr/bin/env node
// The Epitech language server: what the VS Code extension does, spoken over
// LSP for editors without VS Code's API (Zed's extension runs it). It reuses
// ../src, so it formats, reports, hints and fixes exactly like the extension
// and, through its tests, like the Neovim plugin.
//
// What maps where: Banana, hints and Makefile checks are diagnostics; the
// function and depth meters are inlay hints (the file budget sits on line 1);
// rule explanations are hovers; fixes, headers, guards, the bootstrap, new
// projects and the project check are code actions. LSP has no input box, so
// actions that asked a question in VS Code pick the answer themselves (a
// macro's suggested name, the file's name as its description).
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const {
  createConnection, ProposedFeatures, TextDocuments, TextDocumentSyncKind, DiagnosticSeverity, CodeActionKind,
  MarkupKind,
} = require("vscode-languageserver/node");
const { TextDocument } = require("vscode-languageserver-textdocument");

const src = (name) => require(path.join(__dirname, "..", "src", name));
const parser = src("parser");
const data = src("data");
const format = src("format");
const banana = src("banana");
const budget = src("budget");
const check = src("check");
const fixes = src("fixes");
const macro = src("fixes/macro");
const voidFix = src("fixes/void");
const makefileFixes = src("fixes/makefile");
const header = src("header");
const hints = src("hints");
const staticHint = src("hints/static");
const ignoreStore = src("ignore");
const makefile = src("makefile");
const project = src("project");
const rules = src("rules");
const scaffold = src("scaffold");
const projectState = src("state");
const ts = src("ts");
const util = src("util");

const VERSION = (() => {
  try {
    return require(path.join(__dirname, "..", "package.json")).version;
  } catch {
    return "dev";
  }
})();

// Settings ----------------------------------------------------------------------

// The VS Code extension's settings, without the epitech. prefix, nested:
// Zed passes them from "lsp": { "epitech": { "settings": { … } } }.
const DEFAULTS = {
  diagnostics: { enabled: true, command: "epiclang", args: ["-x", "c", "-fsyntax-only"] },
  format: { enabled: true, clangFormat: "clang-format" },
  budget: { functions: true, depth: true, file: true },
  scaffold: { cc: "epiclang", cflags: "", debugCflags: "-g3", errorFile: true },
  hints: { enabled: true, severity: "hint", magicNumbers: true, magicNumbersAllow: [0, 1, -1, 84], static: true,
    types: true, naming: true },
  makefile: { enabled: true },
};

function merge(base, extra) {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) {
    return base;
  }
  const result = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    const current = base[key];
    result[key] = current && typeof current === "object" && !Array.isArray(current) ? merge(current, value) : value;
  }
  return result;
}

let settings = DEFAULTS;

// Accepts { epitech: {…} } or the settings themselves.
function applySettings(value) {
  const own = value && typeof value === "object" && value.epitech ? value.epitech : value;
  settings = merge(DEFAULTS, own);
}

const formatOptions = () => ({ styleFile: data.styleFile, clangFormat: settings.format.clangFormat });
const scaffoldOptions = () => ({ cc: settings.scaffold.cc, cflags: settings.scaffold.cflags,
  debug_cflags: settings.scaffold.debugCflags, error_file: settings.scaffold.errorFile });
const hintOptions = () => ({
  magic_numbers: { enabled: settings.hints.magicNumbers, allow: settings.hints.magicNumbersAllow },
  static: settings.hints.static,
  types: settings.hints.types,
  naming: { enabled: settings.hints.naming },
});

// Ignored files and projects, kept per machine like VS Code's globalState
// (never in the student's repository).
function stateFile() {
  const base = process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state");
  return path.join(base, "epitech-lsp", "state.json");
}

const memento = {
  read() {
    try {
      return JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    } catch {
      return {};
    }
  },
  get(key, fallback) {
    const all = this.read();
    return key in all ? all[key] : fallback;
  },
  async update(key, value) {
    const all = this.read();
    all[key] = value;
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(all, null, 2) + "\n");
  },
};
const ignored = ignoreStore.create(memento);

// Documents ---------------------------------------------------------------------

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);

const fileOf = (uri) => (uri.startsWith("file://") ? decodeURIComponent(new URL(uri).pathname) : undefined);
const uriOf = (file) => "file://" + file.split("/").map(encodeURIComponent).join("/");
const isC = (file) => Boolean(file) && /\.[ch]$/.test(file);
const isMakefile = (file) => Boolean(file) && path.basename(file) === "Makefile";
const linesOf = (text) => text.split(/\r?\n/);
const isIgnored = (file) => !file || ignored.ignored(project.root(file), file);

function log(message) {
  connection.console.log(message);
}

const SEVERITY = { fatal: DiagnosticSeverity.Error, major: DiagnosticSeverity.Error,
  minor: DiagnosticSeverity.Warning, info: DiagnosticSeverity.Information };

function hintSeverity() {
  return { information: DiagnosticSeverity.Information, warning: DiagnosticSeverity.Warning }[settings.hints.severity]
    || DiagnosticSeverity.Hint;
}

function diagnostic(range, message, severity, code, source) {
  return { range, message, severity, code, source };
}

const range = (line, column, endLine, endColumn) => ({ start: { line, character: column },
  end: { line: endLine, character: endColumn } });

// Per file: Banana's last report, the hints, and which functions other files
// use (for the C-A4 hint).
const state = new Map();
const entry = (file) => {
  if (!state.has(file)) {
    state.set(file, { banana: [], hints: [], staticUsed: undefined, job: undefined, timer: undefined });
  }
  return state.get(file);
};

function publish(uri) {
  const file = fileOf(uri);
  const current = entry(file);
  connection.sendDiagnostics({ uri, diagnostics: current.banana.concat(current.hints) });
}

function bananaDiagnostic(found, lines) {
  const line = Math.max(found.line, 0);
  const end = line < lines.length ? lines[line].length : found.column + 1;
  return diagnostic(range(line, found.column, line, Math.max(end, found.column)), found.message,
    SEVERITY[found.level], found.code, "Banana");
}

function refreshHints(document) {
  const file = fileOf(document.uri);
  const current = entry(file);
  current.hints = [];
  if (isIgnored(file)) {
    current.banana = [];
    publish(document.uri);
    return;
  }
  const text = document.getText();
  if (isMakefile(file)) {
    if (settings.makefile.enabled) {
      current.hints = makefile.check(text).map((found) => diagnostic(range(found.line, found.column, found.endLine,
        found.endColumn), found.message, SEVERITY[found.level], found.code, "epitech"));
    }
    publish(document.uri);
    return;
  }
  if (!isC(file) || !settings.hints.enabled) {
    publish(document.uri);
    return;
  }
  try {
    const root = project.root(file);
    const bananaEntries = current.banana.map((found) => ({ line: found.range.start.line, code: found.code }));
    const list = hints.dedup(hints.collect(text, file, { root, staticUsed: current.staticUsed,
      options: hintOptions() }), bananaEntries);
    const severity = hintSeverity();
    current.hints = list.map((hint) => diagnostic(range(hint.line, hint.column, hint.endLine, hint.endColumn),
      hint.message, severity, hint.code, "epitech"));
  } catch (error) {
    log(`hints: ${error.message}`);
  }
  publish(document.uri);
}

function schedule(document, delay = 250) {
  const current = entry(fileOf(document.uri));
  clearTimeout(current.timer);
  current.timer = setTimeout(() => {
    const latest = documents.get(document.uri);
    if (latest) {
      refreshHints(latest);
    }
  }, delay);
}

let warnedBanana = false;

async function runBanana(document) {
  const file = fileOf(document.uri);
  if (!isC(file)) {
    return;
  }
  const current = entry(file);
  if (!settings.diagnostics.enabled || isIgnored(file)) {
    current.banana = [];
    publish(document.uri);
    return;
  }
  if (current.job) {
    current.job.kill();
  }
  const job = banana.run(file, { cmd: settings.diagnostics.command, args: settings.diagnostics.args });
  current.job = job;
  try {
    const found = await job.promise;
    if (current.job === job) {
      const latest = documents.get(document.uri);
      current.banana = found.map((item) => bananaDiagnostic(item, linesOf(latest ? latest.getText() : "")));
      if (latest) {
        refreshHints(latest);
      }
    }
  } catch (error) {
    if (error.code === "ENOENT" && !warnedBanana) {
      warnedBanana = true;
      connection.window.showWarningMessage(`${settings.diagnostics.command} not found: Banana's reports are off. `
        + "Hints, meters, fixes and formatting still work. epitech-toolkit installs it on Arch and Ubuntu.");
    } else if (error.code !== "ENOENT" && error.code !== "KILLED") {
      log(`Banana: ${error.message}`);
    }
  } finally {
    if (current.job === job) {
      current.job = undefined;
    }
  }
}

async function searchStatic(document) {
  const file = fileOf(document.uri);
  if (!file || !/\.c$/.test(file) || !settings.hints.static) {
    return;
  }
  try {
    const root = project.root(file);
    const names = ts.withTree(document.getText(), (tree) => staticHint.candidates(tree).map((fn) => fn.name));
    entry(file).staticUsed = await staticHint.usedElsewhere(root, file, names);
  } catch (error) {
    log(`static: ${error.message}`);
  }
  const latest = documents.get(document.uri);
  if (latest) {
    refreshHints(latest);
  }
}

function opened(document) {
  refreshHints(document);
  runBanana(document);
  searchStatic(document);
}

documents.onDidOpen(({ document }) => opened(document));
documents.onDidChangeContent(({ document }) => schedule(document));
documents.onDidSave(({ document }) => {
  runBanana(document);
  searchStatic(document);
});
documents.onDidClose(({ document }) => {
  const file = fileOf(document.uri);
  const current = state.get(file);
  if (current) {
    clearTimeout(current.timer);
    if (current.job) {
      current.job.kill();
    }
    state.delete(file);
  }
  connection.sendDiagnostics({ uri: document.uri, diagnostics: [] });
});

// Formatting ----------------------------------------------------------------------

let warnedFormat = false;

connection.onDocumentFormatting(({ textDocument }) => {
  const document = documents.get(textDocument.uri);
  const file = document && fileOf(document.uri);
  if (!document || !isC(file) || !settings.format.enabled) {
    return [];
  }
  const text = document.getText();
  try {
    const formatted = format.formatText(text, formatOptions());
    if (formatted === text.replace(/\r\n/g, "\n")) {
      return [];
    }
    return [{ range: { start: { line: 0, character: 0 }, end: document.positionAt(text.length) }, newText: formatted }];
  } catch (error) {
    if (!warnedFormat) {
      warnedFormat = true;
      connection.window.showErrorMessage(`Epitech formatter: ${error.message} (it needs clang-format 21 or newer)`);
    }
    return [];
  }
});

// Inlay hints: the meters ---------------------------------------------------------

connection.languages.inlayHint.on(({ textDocument, range: wanted }) => {
  const document = documents.get(textDocument.uri);
  const file = document && fileOf(document.uri);
  if (!document || !isC(file) || isIgnored(file)) {
    return [];
  }
  const show = { functions: settings.budget.functions, depth: settings.budget.depth };
  let result;
  try {
    result = budget.analyze(document.getText(), budget.DEFAULTS, show);
  } catch (error) {
    log(`budget: ${error.message}`);
    return [];
  }
  const lines = linesOf(document.getText());
  const inlays = [];
  const at = (row, label) => {
    if (row < lines.length && row >= wanted.start.line && row <= wanted.end.line) {
      inlays.push({ position: { line: row, character: lines[row].length }, label, paddingLeft: true });
    }
  };
  for (const [row, chunks] of result.rows) {
    at(row, chunks.map((chunk) => chunk.text).join(""));
  }
  if (settings.budget.file && (!file.endsWith(".h") || result.functions > 0)) {
    at(0, budget.fileText(result).text);
  }
  return inlays;
});

// Hovers: the rule behind a diagnostic ------------------------------------------------

connection.onHover(({ textDocument, position }) => {
  const file = fileOf(textDocument.uri);
  const current = file && state.get(file);
  if (!current) {
    return null;
  }
  const inside = (item) => {
    const { start, end } = item.range;
    const after = position.line > start.line || (position.line === start.line && position.character >= start.character);
    const before = position.line < end.line || (position.line === end.line && position.character <= end.character);
    return after && before;
  };
  const seen = new Set();
  const parts = [];
  for (const item of current.banana.concat(current.hints)) {
    const rule = rules.byCode[item.code];
    if (rule && inside(item) && !seen.has(item.code)) {
      seen.add(item.code);
      parts.push(rules.markdown(rule));
    }
  }
  return parts.length > 0 ? { contents: { kind: MarkupKind.Markdown, value: parts.join("\n\n---\n\n") } } : null;
});

// Code actions --------------------------------------------------------------------

const edit = (uri, edits) => ({ changes: { [uri]: edits } });
const toEdit = (change) => ({ range: range(change.start.line, change.start.character, change.end.line,
  change.end.character), newText: change.newText });
const command = (title, name, ...args) => ({ title, command: name, arguments: args });

function fixActions(document, wanted, context) {
  const file = fileOf(document.uri);
  const text = document.getText();
  let found = [];
  try {
    found = fixes.actions(text, { start: wanted.start.line, end: wanted.end.line, endCharacter: wanted.end.character,
      empty: wanted.start.line === wanted.end.line && wanted.start.character === wanted.end.character }, {
      file, projectRoot: project.root(file), formatOptions: formatOptions(), staticUsed: entry(file).staticUsed,
    });
  } catch (error) {
    log(`fixes: ${error.message}`);
  }
  const result = [];
  for (const action of found) {
    const diagnostics = (context.diagnostics || []).filter((item) => item.code === action.rule);
    const kind = action.kind === "refactor.rewrite" ? CodeActionKind.RefactorRewrite : CodeActionKind.QuickFix;
    if (action.command && action.command.name === "epitech.extractMacro") {
      result.push(...macroActions(document, action, diagnostics));
      continue;
    }
    if (action.command) {
      if (COMMANDS[action.command.name]) {
        result.push({ title: action.title, kind: action.kind === "refactor.extract" ? CodeActionKind.RefactorExtract
          : kind, diagnostics, command: command(action.title, action.command.name, document.uri,
          ...action.command.arguments) });
      }
      continue;
    }
    const changes = { [document.uri]: action.edits.map(toEdit) };
    for (const [other, list] of Object.entries(action.otherFiles || {})) {
      changes[uriOf(other)] = list.map(toEdit);
    }
    result.push({ title: action.title, kind, diagnostics, isPreferred: diagnostics.length > 0, edit: { changes } });
  }
  return result;
}

// C-G9 without an input box: the existing macros with that value, then a new
// one under the suggested name (rename it with clangd afterwards).
function macroActions(document, action, diagnostics) {
  const [row, column, text] = action.command.arguments;
  const file = fileOf(document.uri);
  const root = project.root(file);
  const result = [];
  for (const known of macro.existing(root, text)) {
    result.push({ title: `Use ${known.name} for ${text} (C-G9)`, kind: CodeActionKind.QuickFix, diagnostics,
      command: command(`Use ${known.name}`, "epitech.extractMacro", document.uri, row, column, text, known.name,
        known.file) });
  }
  const suggested = ts.withTree(document.getText(), (tree) => macro.suggest(tree, row, column))
    || `VALUE_${text.replace(/[^A-Za-z0-9]/g, "_").toUpperCase()}`;
  if (!macro.existing(root, text).some((known) => known.name === suggested)) {
    result.push({ title: `Extract ${text} into a macro ${suggested} (C-G9)`, kind: CodeActionKind.QuickFix,
      diagnostics, command: command(`Extract ${text}`, "epitech.extractMacro", document.uri, row, column, text,
        suggested) });
  }
  return result;
}

function headerDescription(file) {
  if (isMakefile(file)) {
    return "Makefile";
  }
  const words = path.basename(file).replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "File description";
}

// Actions that work on the file or the project rather than a diagnostic.
function sourceActions(document, wanted, context) {
  const file = fileOf(document.uri);
  const lines = linesOf(document.getText());
  const root = project.root(file);
  const result = [];
  const near = wanted.start.line <= 10;

  if (near && !header.existingHeader(lines.slice(0, 8))) {
    result.push({ title: "Add the Epitech header (C-G1)", kind: CodeActionKind.QuickFix,
      command: command("Add the Epitech header", "epitech.insertHeader", document.uri) });
  }
  if (file.endsWith(".h")) {
    const guarded = header.guard(lines, file);
    if (guarded.result !== "present") {
      let text = guarded.lines.join("\n");
      if (!text.endsWith("\n")) {
        text += "\n";
      }
      result.push({ title: guarded.result === "added" ? "Add an include guard (C-H2)" : "Replace #pragma once with "
        + "an include guard (C-H2)", kind: CodeActionKind.QuickFix,
      edit: edit(document.uri, [{ range: range(0, 0, lines.length, 0), newText: text }]) });
    }
  }
  if (isC(file)) {
    const voids = (context.diagnostics || []).some((item) => item.code === "C-F6") ? voidFix.edits(document.getText())
      : [];
    if (voids.length > 1) {
      result.push({ title: `Add (void) to the ${voids.length} empty parameter lists of the file (C-F6)`,
        kind: CodeActionKind.QuickFix, edit: edit(document.uri, voids.map((change) => ({
          range: range(change.start.row, change.start.column, change.end.row, change.end.column),
          newText: change.newText }))) });
    }
    if (/\.c$/.test(file) && fs.existsSync(path.join(root, "Makefile")) && near) {
      const relative = path.relative(root, file);
      const makefileLines = fs.readFileSync(path.join(root, "Makefile"), "utf8").replace(/\n$/, "").split("\n");
      const added = scaffold.addSource(makefileLines, relative, scaffold.sourceVariable(relative, makefileLines));
      if (added.lines && added.lines.join("\n") !== makefileLines.join("\n")) {
        result.push({ title: `Add ${relative} to the Makefile`, kind: CodeActionKind.QuickFix,
          edit: edit(uriOf(path.join(root, "Makefile")), [{ range: range(0, 0, makefileLines.length, 0),
            newText: added.lines.join("\n") + "\n" }]) });
      }
    }
  }

  const parent = scaffold.bootstrapParent(root);
  if (!fs.existsSync(path.join(parent, scaffold.BOOTSTRAP, "Makefile"))) {
    result.push({ title: "Epitech: set up bootstrap/", kind: CodeActionKind.Source,
      command: command("Set up bootstrap/", "epitech.newBootstrap", document.uri) });
  }
  if (!fs.existsSync(path.join(root, "Makefile"))) {
    const dir = path.dirname(file);
    result.push({ title: `Epitech: create the project ${path.basename(dir)} here`, kind: CodeActionKind.Source,
      command: command("New project", "epitech.newProject", uriOf(dir), []) });
    result.push({ title: `Epitech: create the project ${path.basename(dir)} here, with CSFML`,
      kind: CodeActionKind.Source, command: command("New project", "epitech.newProject", uriOf(dir),
        scaffold.libraryFlags([0, 1])) });
  }
  if (isC(file)) {
    result.push({ title: "Epitech: sync the header's prototypes (C-H1)", kind: CodeActionKind.Source,
      command: command("Sync the header", "epitech.syncHeader", document.uri) });
  }
  result.push({ title: "Epitech: check the whole project", kind: CodeActionKind.Source,
    command: command("Check the project", "epitech.checkProject", document.uri) });
  const silenced = ignored.ignored(root, file);
  const projectSilenced = ignored.ignored(root);
  if (!projectSilenced) {
    result.push({ title: silenced ? "Epitech: warnings back on in this file" : "Epitech: silence warnings in this file",
      kind: CodeActionKind.Source, command: command("Ignore", "epitech.ignore", document.uri, "file", !silenced) });
  }
  result.push({ title: projectSilenced ? "Epitech: warnings back on in this project"
    : "Epitech: silence warnings in this project", kind: CodeActionKind.Source,
  command: command("Ignore", "epitech.ignore", document.uri, "project", !projectSilenced) });
  return result;
}

connection.onCodeAction(({ textDocument, range: wanted, context }) => {
  const document = documents.get(textDocument.uri);
  const file = document && fileOf(document.uri);
  if (!document || !file) {
    return [];
  }
  const result = [];
  try {
    if (isC(file)) {
      result.push(...fixActions(document, wanted, context), ...moveActions(document, wanted));
    } else if (isMakefile(file)) {
      for (const action of makefileFixes.actions(document.getText(), { start: wanted.start.line,
        end: wanted.end.line })) {
        result.push({ title: action.title, kind: CodeActionKind.QuickFix, edit: edit(document.uri,
          action.edits.map(toEdit)) });
      }
    }
    if (isC(file) || isMakefile(file)) {
      result.push(...sourceActions(document, wanted, context));
    }
  } catch (error) {
    log(`code actions: ${error.message}`);
  }
  if (context.only && context.only.length > 0) {
    return result.filter((action) => context.only.some((kind) => action.kind === kind
      || (action.kind || "").startsWith(kind + ".")));
  }
  return result;
});

// Commands ----------------------------------------------------------------------

async function apply(label, workspaceEdit) {
  const result = await connection.workspace.applyEdit({ label, edit: workspaceEdit });
  if (!result.applied) {
    throw new Error(result.failureReason || "the editor refused the edit");
  }
}

async function show(file) {
  try {
    await connection.window.showDocument({ uri: uriOf(file), takeFocus: true });
  } catch {
    // Not every editor opens documents for a server.
  }
}

function projectHeaderFile(root) {
  const name = scaffold.base(project.name(root));
  const preferred = path.join(root, "include", `${name}.h`);
  if (fs.existsSync(preferred)) {
    return preferred;
  }
  const headers = (project.files(root, ["*.h"]) || []).map((file) => path.join(root, file));
  return headers.length === 1 ? headers[0] : preferred;
}

function includeName(root, file, headerFile) {
  for (const dir of project.buildIncludeDirs(root, file)) {
    const relative = path.relative(dir, headerFile);
    if (!relative.startsWith("..")) {
      return relative;
    }
  }
  return path.relative(path.dirname(file), headerFile);
}

function includeRow(lines) {
  let last = -1;
  lines.forEach((line, i) => {
    if (/^\s*#\s*include/.test(line)) {
      last = i;
    }
  });
  if (last >= 0) {
    return last + 1;
  }
  const existing = header.existingHeader(lines);
  return existing ? existing.start + 6 + (lines[existing.start + 6] === "" ? 1 : 0) : 0;
}

async function extractMacro(uri, row, column, text, name, knownFile) {
  const document = documents.get(uri);
  if (!document) {
    return;
  }
  const file = fileOf(uri);
  const root = project.root(file);
  const value = knownFile ? text : macro.definedValue(root, name);
  if (!knownFile && value !== undefined && value !== text) {
    connection.window.showErrorMessage(`${name} is already defined as ${value}`);
    return;
  }
  const target = knownFile || projectHeaderFile(root);
  const changes = { [uri]: [{ range: range(row, column, row, column + text.length), newText: name }] };
  if (!knownFile && value === undefined) {
    let lines;
    const documentChanges = [];
    if (fs.existsSync(target)) {
      lines = fs.readFileSync(target, "utf8").replace(/\n$/, "").split("\n");
    } else {
      lines = header.newHeaderFile(target, project.name(root), `Declarations for ${project.name(root)}`,
        String(new Date().getFullYear()));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, lines.join("\n") + "\n");
      void documentChanges;
    }
    const next = macro.insertDefine(lines, name, text);
    changes[uriOf(target)] = [{ range: range(0, 0, lines.length, 0), newText: next.join("\n") + "\n" }];
  }
  if (path.resolve(target) !== path.resolve(file)) {
    const include = includeName(root, file, target);
    const lines = linesOf(document.getText());
    if (!lines.some((line) => line.includes(`"${include}"`))) {
      const at = includeRow(lines);
      changes[uri].push({ range: range(at, 0, at, 0), newText: `#include "${include}"\n` });
    }
  }
  await apply(`Extract ${text}`, { changes });
}

async function insertHeader(uri) {
  const document = documents.get(uri);
  const file = fileOf(uri);
  if (!document || !file) {
    return;
  }
  const style = isMakefile(file) ? header.styles.make : header.styles.c;
  const lines = linesOf(document.getText());
  const root = project.root(file);
  const inserted = header.newHeader(lines, style, project.name(root), headerDescription(file),
    String(new Date().getFullYear()));
  await apply("Epitech header", edit(uri, [{ range: range(inserted.at, 0, inserted.at, 0),
    newText: inserted.lines.join("\n") + "\n" }]));
}

async function newBootstrap(uri) {
  const file = fileOf(uri);
  const dir = scaffold.bootstrapParent(project.root(file));
  const written = scaffold.createBootstrap(dir, scaffoldOptions());
  if (written === undefined) {
    connection.window.showInformationMessage("bootstrap/ is already set up");
  } else {
    connection.window.showInformationMessage(`Created ${written.join(", ")}`);
  }
  await show(path.join(dir, scaffold.BOOTSTRAP, "src", "main.c"));
}

async function newProject(uri, ldlibs) {
  const dir = fileOf(uri);
  const name = path.basename(dir);
  const written = scaffold.create(dir, name, ldlibs || [], scaffoldOptions(), formatOptions());
  if (!written) {
    connection.window.showWarningMessage(`${name} already has a Makefile`);
    return;
  }
  if (!fs.existsSync(path.join(dir, ".git"))) {
    await new Promise((resolve) => spawn("git", ["init", "-q"], { cwd: dir }).on("close", resolve).on("error", resolve));
  }
  connection.window.showInformationMessage(`Created ${name}: ${written.join(", ")}`);
  await show(path.join(dir, "src", "main.c"));
}

// The files each project's last check published diagnostics for.
const checkedFiles = new Map();

async function checkProject(uri) {
  const root = project.root(fileOf(uri));
  if (!project.files(root, [])) {
    connection.window.showWarningMessage(`${path.basename(root)} isn't a git repository: the check covers tracked files`);
    return;
  }
  const progress = await connection.window.createWorkDoneProgress();
  progress.begin("Epitech check", 0, "", false);
  let result;
  try {
    result = await check.run(root, {
      cmd: settings.diagnostics.command, args: settings.diagnostics.args, hints: settings.hints.enabled,
      makefile: settings.makefile.enabled, ignored: (file) => ignored.ignored(root, path.join(root, file)),
      hintOptions: hintOptions(), progress: (done, total) => progress.report(Math.round((done * 100) / Math.max(total, 1)),
        `${done}/${total} files`),
    });
  } finally {
    progress.done();
  }
  // Every file with something to say shows up in the editor's diagnostics.
  const byFile = new Map();
  for (const found of result.entries) {
    if (!byFile.has(found.file)) {
      byFile.set(found.file, []);
    }
    byFile.get(found.file).push(found);
  }
  // Files of the last check that came out clean lose its reports.
  for (const file of checkedFiles.get(root) || []) {
    if (!byFile.has(file)) {
      const open = documents.get(uriOf(file));
      if (open) {
        entry(file).banana = [];
        refreshHints(open);
      } else {
        connection.sendDiagnostics({ uri: uriOf(file), diagnostics: [] });
      }
    }
  }
  checkedFiles.set(root, new Set(byFile.keys()));
  for (const [file, list] of byFile) {
    const open = documents.get(uriOf(file));
    const lines = open ? linesOf(open.getText()) : (fs.existsSync(file) ? linesOf(fs.readFileSync(file, "utf8")) : []);
    const bananaList = list.filter((found) => found.source === "Banana").map((found) => bananaDiagnostic(found, lines));
    if (open) {
      entry(file).banana = bananaList;
      refreshHints(open);
    } else {
      const others = list.filter((found) => found.source !== "Banana").map((found) => {
        const line = Math.max(found.line, 0);
        const end = line < lines.length ? lines[line].length : found.column + 1;
        return diagnostic(range(line, found.column, line, Math.max(end, found.column)),
          `${found.code} ${found.message}`, found.level === "hint" ? hintSeverity() : SEVERITY[found.level] ||
          DiagnosticSeverity.Warning, found.code, "epitech");
      });
      connection.sendDiagnostics({ uri: uriOf(file), diagnostics: bananaList.concat(others) });
    }
  }
  const failing = result.counts.fatal + result.counts.major;
  const message = `Epitech check: ${result.text}${result.bananaMissing ? ` (${settings.diagnostics.command} not found:`
    + " repository rules, Makefiles and hints only)" : ""}`;
  (failing > 0 ? connection.window.showWarningMessage : connection.window.showInformationMessage)(message);
  const tracked = (project.files(root, []) || []).filter((file) => check.unwantedPattern(file));
  if (tracked.length > 0) {
    const choice = await connection.window.showWarningMessage(`${tracked.length} compiled or temporary file`
      + `${tracked.length > 1 ? "s are" : " is"} tracked (C-O1): ${tracked.join(", ")}`, { title: "Untrack them" });
    if (choice) {
      await untrack(root, tracked);
    }
  }
}

function git(args, cwd) {
  return new Promise((resolve) => {
    let stderr = "";
    const child = spawn("git", args, { cwd });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => resolve({ code, stderr }));
    child.on("error", (error) => resolve({ code: -1, stderr: error.message }));
  });
}

async function untrack(root, files) {
  const result = await git(["rm", "--cached", "-q", "--", ...files], root);
  if (result.code !== 0) {
    connection.window.showErrorMessage(`git rm --cached failed: ${result.stderr.trim()}`);
    return;
  }
  const gitignore = path.join(root, ".gitignore");
  const lines = fs.existsSync(gitignore) ? fs.readFileSync(gitignore, "utf8").split("\n").filter(Boolean) : [];
  for (const file of files) {
    const pattern = check.unwantedPattern(file).replace(/^#/, "\\#");
    if (!lines.includes(pattern)) {
      lines.push(pattern);
    }
  }
  fs.writeFileSync(gitignore, lines.join("\n") + "\n");
  connection.window.showInformationMessage(`Untracked ${files.join(", ")}; .gitignore updated`);
}

async function setIgnored(uri, scope, value) {
  const file = fileOf(uri);
  const root = project.root(file);
  await ignored.set(root, scope === "file" ? file : undefined, value);
  for (const document of documents.all()) {
    const other = fileOf(document.uri);
    if (other && project.root(other) === root) {
      opened(document);
    }
  }
  connection.window.showInformationMessage(`Epitech warnings ${value ? "off" : "back on"} in this ${scope}`);
}

// An open document's lines (unsaved changes included), or undefined.
function readOpen(file) {
  const document = documents.get(uriOf(file));
  return document ? linesOf(document.getText().replace(/\n$/, "")) : undefined;
}

// Writes { file: lines }: open documents through the editor (undo works),
// the others straight to disk.
async function writeFiles(label, changes) {
  const edits = {};
  for (const [file, lines] of Object.entries(changes)) {
    const document = documents.get(uriOf(file));
    if (document) {
      edits[document.uri] = [{ range: range(0, 0, document.lineCount, 0), newText: lines.join("\n") + "\n" }];
    } else {
      util.writeLines(file, lines);
    }
  }
  if (Object.keys(edits).length > 0) {
    await apply(label, { changes: edits });
  }
}

// The project header; with several, the user picks one from a message's
// buttons (LSP has no list picker), and it's remembered.
async function pickHeader(root, question) {
  const known = util.knownProjectHeader(root, projectState.get(root));
  if (known) {
    return known;
  }
  const choices = util.headerChoices(root);
  const picked = await connection.window.showInformationMessage(question, ...choices.map((title) => ({ title })));
  if (!picked) {
    return undefined;
  }
  projectState.update(root, { header: picked.title });
  return path.join(root, picked.title);
}

async function syncHeader(uri) {
  const root = project.root(fileOf(uri));
  const headerFile = await pickHeader(root, "Which header gets the prototypes?");
  if (!headerFile) {
    return;
  }
  const result = src("header_sync").run(root, { headerFile, formatOptions: formatOptions(), read: readOpen,
    write: false });
  if (result.error) {
    connection.window.showWarningMessage(result.error);
    return;
  }
  await writeFiles("Sync the header", { [result.file]: result.lines });
  connection.window.showInformationMessage(result.summary);
}

async function moveToHeader(uri, row) {
  const moveHeader = src("fixes/move_header");
  const document = documents.get(uri);
  const file = fileOf(uri);
  if (!document || !file) {
    return;
  }
  const root = project.root(file);
  const target = moveHeader.target(root, file) || await pickHeader(root, "Which header should it go to?");
  if (!target) {
    return;
  }
  const result = moveHeader.move(document.getText().replace(/\n$/, ""), file, row, target,
    readOpen(target) || util.readLines(target));
  if (!result) {
    connection.window.showWarningMessage("Nothing to move here anymore");
    return;
  }
  await writeFiles("Move to the header", { [file]: result.source, [target]: result.header });
  connection.window.showInformationMessage(`Moved to ${util.relative(target, root) || target}`);
}

async function addLibCall(uri, name) {
  const document = documents.get(uri);
  const file = fileOf(uri);
  if (!document || !file) {
    return;
  }
  const root = project.root(file);
  const lines = linesOf(document.getText().replace(/\n$/, ""));
  const result = src("fixes/lib").addTo(lines, file, root, name, formatOptions());
  if (result.lines !== lines) {
    await writeFiles("Add to lib/my", { [file]: result.lines });
  }
  const text = `Added ${result.added.join(", ") || name} to lib/my`;
  if (result.linked || result.added.length === 0) {
    connection.window.showInformationMessage(text);
  } else {
    connection.window.showWarningMessage(`${text}. Your Makefile doesn't build lib/my yet: add $(MAKE) -C lib/my`
      + " before linking, and -L./lib/my -lmy.");
  }
}

// { file: edits } (fixes/edits.js shape) as an LSP workspace edit.
function workspaceEdit(changes) {
  const result = {};
  for (const [file, edits] of Object.entries(changes)) {
    result[uriOf(file)] = edits.map(toEdit);
  }
  return { changes: result };
}

function manualMessage(root, message, manual) {
  if (manual.length === 0) {
    connection.window.showInformationMessage(message);
    return;
  }
  const places = manual.slice(0, 5).map((entry) => `${path.relative(root, entry.file)}:${entry.line + 1} `
    + `(${entry.text})`).join(", ");
  connection.window.showWarningMessage(`${message}; fix by hand: ${places}${manual.length > 5 ? "…" : ""}`);
}

// Extract to a function, under a free name (<function>_part): LSP has no
// input box, so the name is to be changed with a rename (clangd's F2).
async function extractFunction(uri, first, last) {
  const document = documents.get(uri);
  const file = fileOf(uri);
  if (!document || !file) {
    return;
  }
  const text = document.getText();
  const result = src("fixes/extract").extract(text.replace(/\n$/, ""), first, last, undefined, project.root(file),
    formatOptions());
  if (result.error) {
    connection.window.showWarningMessage(result.error);
    return;
  }
  await apply(`Extract to ${result.name}`, edit(uri, [{ range: range(0, 0, document.lineCount, 0),
    newText: result.lines.join("\n") + "\n" }]));
  connection.window.showInformationMessage(`Extracted to ${result.name}; rename it to say what it does`);
}

// Move functions to another file: <dir>/<first function>.c, made static
// helpers both files need non-static (the title says so).
function moveActions(document, wanted) {
  const file = fileOf(document.uri);
  if (!file || !file.endsWith(".c") || (wanted.start.line === wanted.end.line
    && wanted.start.character === wanted.end.character)) {
    return [];
  }
  const split = src("split");
  const root = project.root(file);
  const preview = split.preview(document.getText().replace(/\n$/, ""), wanted.start.line, wanted.end.line);
  if (preview.error) {
    return [];
  }
  const relative = util.relative(file, root) || path.basename(file);
  const target = path.posix.join(path.posix.dirname(relative), `${preview.moved[0]}.c`);
  if (split.resolveTarget(file, root, target).error) {
    return [];
  }
  const shared = preview.shared.length > 0 ? ` (makes ${preview.shared.join(", ")} non-static)` : "";
  const title = `Move ${preview.moved.join(", ")} to ${target}${shared} (C-O3)`;
  return [{ title, kind: "refactor.move",
    command: command(title, "epitech.moveFunctions", document.uri, wanted.start.line, wanted.end.line, target) }];
}

async function moveFunctions(uri, first, last, target) {
  const document = documents.get(uri);
  const file = fileOf(uri);
  if (!document || !file) {
    return;
  }
  const root = project.root(file);
  const split = src("split");
  const resolved = split.resolveTarget(file, root, target);
  const existing = readOpen(resolved.target) || (fs.existsSync(resolved.target) ? util.readLines(resolved.target) : []);
  const makefile = path.join(root, "Makefile");
  const result = split.move(document.getText().replace(/\n$/, ""), file, root, first, last, target, {
    description: `Moved from ${path.basename(file)}`, targetExisting: existing,
    makefileLines: fs.existsSync(makefile) ? readOpen(makefile) || util.readLines(makefile) : undefined });
  if (result.error) {
    connection.window.showWarningMessage(result.error);
    return;
  }
  const changes = { [file]: result.source, [result.file]: result.target,
    ...(result.makefile ? { [makefile]: result.makefile } : {}) };
  await writeFiles(`Move to ${result.relative}`, changes);
  let message = `Moved ${result.moved.join(", ")} to ${result.relative}`;
  if (result.makefileError) {
    message += `; ${result.makefileError}`;
  }
  if (util.knownProjectHeader(root, projectState.get(root))) {
    const sync = src("header_sync").run(root, { formatOptions: formatOptions(), read: readOpen, write: false });
    if (!sync.error) {
      await writeFiles("Sync the header", { [sync.file]: sync.lines });
      message += `, ${sync.summary}`;
    }
  }
  connection.window.showInformationMessage(message);
}

async function structPtr(uri, row, index) {
  const document = documents.get(uri);
  const file = fileOf(uri);
  if (!document || !file) {
    return;
  }
  const root = project.root(file);
  const result = src("fixes/struct_ptr").convert(document.getText().replace(/\n$/, ""), file, root, row, index,
    readOpen);
  if (!result) {
    connection.window.showWarningMessage("Nothing to pass by pointer here anymore");
    return;
  }
  await apply(`Pass ${result.name} by pointer`, workspaceEdit(result.changes));
  manualMessage(root, `${result.name} is passed by pointer`, result.manual);
}

const COMMANDS = {
  "epitech.syncHeader": syncHeader,
  "epitech.structPtr": structPtr,
  "epitech.extract": extractFunction,
  "epitech.moveFunctions": moveFunctions,
  "epitech.lib": addLibCall,
  "epitech.moveToHeader": moveToHeader,
  "epitech.extractMacro": extractMacro,
  "epitech.insertHeader": insertHeader,
  "epitech.newBootstrap": newBootstrap,
  "epitech.newProject": newProject,
  "epitech.checkProject": checkProject,
  "epitech.ignore": setIgnored,
};

connection.onExecuteCommand(async ({ command: name, arguments: args }) => {
  const handler = COMMANDS[name];
  if (!handler) {
    return null;
  }
  try {
    await handler(...(args || []));
  } catch (error) {
    connection.window.showErrorMessage(`Epitech: ${error.message}`);
  }
  return null;
});

// Lifecycle ---------------------------------------------------------------------

connection.onInitialize(async (params) => {
  applySettings(params.initializationOptions);
  await parser.init();
  return {
    capabilities: {
      textDocumentSync: { openClose: true, change: TextDocumentSyncKind.Incremental, save: { includeText: false } },
      documentFormattingProvider: true,
      codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix, CodeActionKind.RefactorRewrite,
        CodeActionKind.RefactorExtract, "refactor.move",
        CodeActionKind.Source] },
      hoverProvider: true,
      inlayHintProvider: true,
      executeCommandProvider: { commands: Object.keys(COMMANDS) },
    },
    serverInfo: { name: "epitech", version: VERSION },
  };
});

connection.onInitialized(async () => {
  try {
    const value = await connection.workspace.getConfiguration("epitech");
    if (value) {
      applySettings(value);
    }
  } catch {
    // The client has no workspace/configuration: initializationOptions it is.
  }
});

connection.onDidChangeConfiguration(({ settings: value }) => {
  if (value) {
    applySettings(value);
  }
  for (const document of documents.all()) {
    opened(document);
  }
  connection.languages.inlayHint.refresh().catch(() => {});
});

if (process.argv.includes("--version")) {
  process.stdout.write(`epitech-lsp ${VERSION}\n`);
  process.exit(0);
}

documents.listen(connection);
connection.listen();
