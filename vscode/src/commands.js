// VS Code commands for the refactorings and tools that touch several files:
// header sync, move to header, pass by pointer, extract to a function, move
// functions to another file, libmy, make, the push guard and lazygit. The
// work is done by the editor-free modules (header_sync.js, split.js,
// fixes/*.js, make.js, hooks.js); this file asks for what they need and
// applies their results.
"use strict";

const vscode = require("vscode");
const fs = require("fs");
const path = require("path");
const data = require("./data");
const project = require("./project");
const state = require("./state");
const ts = require("./ts");
const util = require("./util");

const config = () => vscode.workspace.getConfiguration("epitech");
const formatOptions = () => ({ styleFile: data.styleFile, clangFormat: config().get("format.clangFormat") });

const openDocument = (file) => vscode.workspace.textDocuments.find((document) => document.uri.scheme === "file"
  && path.resolve(document.fileName) === path.resolve(file));

// An open editor's lines for file (unsaved changes included), or undefined.
function readOpen(file) {
  const document = openDocument(file);
  return document ? document.getText().replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n") : undefined;
}

// Writes { file: lines }: through the editor for open files (so undo works),
// straight to disk for the others.
async function writeFiles(changes) {
  const edit = new vscode.WorkspaceEdit();
  let edited = false;
  for (const [file, lines] of Object.entries(changes)) {
    const document = openDocument(file);
    if (document) {
      edit.replace(document.uri, new vscode.Range(0, 0, document.lineCount, 0), lines.join("\n") + "\n");
      edited = true;
    } else {
      util.writeLines(file, lines);
    }
  }
  if (edited) {
    await vscode.workspace.applyEdit(edit);
  }
}

function currentRoot() {
  const editor = vscode.window.activeTextEditor;
  if (editor && editor.document.uri.scheme === "file") {
    return project.root(editor.document.fileName);
  }
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  return folder && project.root(folder.uri.fsPath);
}

// The project header, asked (and remembered) when there are several.
async function projectHeader(root, placeHolder) {
  const known = util.knownProjectHeader(root, state.get(root));
  if (known) {
    return { file: known };
  }
  const picked = await vscode.window.showQuickPick(util.headerChoices(root), { placeHolder });
  if (!picked) {
    return undefined;
  }
  state.update(root, { header: picked });
  return { file: path.join(root, picked), chosen: true };
}

// Epitech: Sync the Header's Prototypes.
async function syncHeader() {
  const root = currentRoot();
  if (!root) {
    vscode.window.showWarningMessage("Open a file of the project first");
    return;
  }
  const sync = require("./header_sync");
  const target = await projectHeader(root, "Header that gets the prototypes");
  if (!target) {
    return;
  }
  let dirs = state.get(root).header_dirs;
  if (!dirs) {
    const answer = await vscode.window.showInputBox({ prompt: "Directories whose functions go in the header",
      value: sync.defaultDirs(root).join(" ") });
    if (!answer || !answer.trim()) {
      return;
    }
    dirs = answer.trim().split(/[\s,]+/);
  }
  const result = sync.run(root, { headerFile: target.file, dirs, formatOptions: formatOptions(), read: readOpen,
    write: false });
  if (result.error) {
    vscode.window.showWarningMessage(result.error.replace("no include guard", "no include guard (Epitech: Add an"
      + " Include Guard adds one)"));
    return;
  }
  await writeFiles({ [result.file]: result.lines });
  vscode.window.showInformationMessage(result.summary);
}

// The C-H1 action: the item on row moves to the header (asked when it
// isn't include/<file>.h or the remembered one).
async function moveToHeader(uri, row) {
  const moveHeader = require("./fixes/move_header");
  const document = await vscode.workspace.openTextDocument(uri);
  const file = document.fileName;
  const root = project.root(file);
  let target = moveHeader.target(root, file);
  if (!target) {
    const picked = await projectHeader(root, "Header to move it to");
    if (!picked) {
      return;
    }
    target = picked.file;
  }
  const headerLines = readOpen(target) || util.readLines(target);
  const result = moveHeader.move(document.getText().replace(/\n$/, ""), file, row, target, headerLines);
  if (!result) {
    vscode.window.showWarningMessage("Nothing to move here anymore");
    return;
  }
  await writeFiles({ [file]: result.source, [target]: result.header });
  vscode.window.showInformationMessage(`Moved to ${util.relative(target, root) || target}`);
}

// The action on a call to a libmy function the project lacks.
async function addLibCall(uri, name) {
  const libFix = require("./fixes/lib");
  const document = await vscode.workspace.openTextDocument(uri);
  const file = document.fileName;
  const root = project.root(file);
  const lines = document.getText().replace(/\n$/, "").split("\n");
  const result = libFix.addTo(lines, file, root, name, formatOptions());
  if (result.lines !== lines) {
    await writeFiles({ [file]: result.lines });
  }
  libMessage(root, result);
}

function libMessage(root, result) {
  if (result.added.length === 0) {
    vscode.window.showInformationMessage("lib/my already has them");
    return;
  }
  const lib = require("./lib");
  const text = `Added ${result.added.join(", ")} to lib/my (prototypes in ${lib.headerPath(root)})`;
  if (result.linked) {
    vscode.window.showInformationMessage(text);
  } else {
    vscode.window.showWarningMessage(`${text}. Your Makefile doesn't build lib/my yet: add $(MAKE) -C lib/my before `
      + "linking, and -L./lib/my -lmy.");
  }
}

// Epitech: Add libmy Functions: pick from the Pool's libmy.
async function addLib() {
  const root = currentRoot();
  if (!root) {
    vscode.window.showWarningMessage("Open a file of the project first");
    return;
  }
  const lib = require("./lib");
  const scaffold = require("./scaffold");
  const missing = lib.missing(root, lib.names());
  if (missing.length === 0) {
    vscode.window.showInformationMessage("lib/my already has every libmy function");
    return;
  }
  const picked = await vscode.window.showQuickPick(missing.map((name) => ({ label: name,
    description: scaffold.catalog()[name].prototype })), { canPickMany: true,
    placeHolder: "libmy functions to add (what they call comes along)" });
  if (!picked || picked.length === 0) {
    return;
  }
  libMessage(root, lib.add(root, picked.map((item) => item.label), formatOptions()));
}

// Applies { file: edits } (fixes/edits.js shape) as one WorkspaceEdit.
async function applyChanges(changes) {
  const edit = new vscode.WorkspaceEdit();
  for (const [file, edits] of Object.entries(changes)) {
    for (const change of edits) {
      edit.replace(vscode.Uri.file(file), new vscode.Range(change.start.line, change.start.character,
        change.end.line, change.end.character), change.newText);
    }
  }
  return vscode.workspace.applyEdit(edit);
}

// Places left for the user ({ file, line, column, text }): a message, then
// a list to jump to them.
async function showManual(root, message, manual) {
  const choice = await vscode.window.showWarningMessage(`${message}; ${manual.length} `
    + `${manual.length === 1 ? "place" : "places"} to fix by hand`, "Show");
  if (choice !== "Show") {
    return;
  }
  const picked = await vscode.window.showQuickPick(manual.map((entry) => ({ label: entry.text,
    description: `${path.relative(root, entry.file)}:${entry.line + 1}`, entry })), { placeHolder: message });
  if (picked) {
    const position = new vscode.Position(picked.entry.line, picked.entry.column);
    await vscode.window.showTextDocument(vscode.Uri.file(picked.entry.file),
      { selection: new vscode.Range(position, position) });
  }
}

// The C-F7 action: the parameter becomes a pointer, prototypes and calls
// follow.
async function structPtr(uri, row, index) {
  const document = await vscode.workspace.openTextDocument(uri);
  const root = project.root(document.fileName);
  const result = require("./fixes/struct_ptr").convert(document.getText().replace(/\n$/, ""), document.fileName,
    root, row, index, readOpen);
  if (!result) {
    vscode.window.showWarningMessage("Nothing to pass by pointer here anymore");
    return;
  }
  await applyChanges(result.changes);
  const message = `${result.name} is passed by pointer`;
  if (result.manual.length > 0) {
    await showManual(root, message, result.manual);
  } else {
    vscode.window.showInformationMessage(message);
  }
}

// The C-F4 action: asks the new function's name (checked as it's typed),
// then extracts rows first..last.
async function extractFunction(uri, first, last) {
  const extract = require("./fixes/extract");
  const document = await vscode.workspace.openTextDocument(uri);
  const root = project.root(document.fileName);
  const source = () => document.getText().replace(/\n$/, "");
  const suggested = ts.withTree(source(), (tree) => {
    const decided = extract.plan(tree, source(), first, last, root);
    return decided && !decided.refused ? extract.defaultName(decided) : undefined;
  });
  const checked = extract.extract(source(), first, last, suggested || "x", root, formatOptions());
  if (checked.error && !checked.error.startsWith("Can't name it")) {
    vscode.window.showWarningMessage(checked.error);
    return;
  }
  const name = await vscode.window.showInputBox({ prompt: "Name of the new function", value: suggested,
    validateInput: (value) => extract.validateName(source(), first, last, value, root) || undefined });
  if (!name) {
    return;
  }
  const result = extract.extract(source(), first, last, name, root, formatOptions());
  if (result.error) {
    vscode.window.showWarningMessage(result.error);
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, new vscode.Range(0, 0, document.lineCount, 0), result.lines.join("\n") + "\n");
  await vscode.workspace.applyEdit(edit);
}

// Epitech: Move Functions to Another File: the functions the selection
// touches go to a .c file asked for, the Makefile and the header follow.
async function moveFunctions() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.uri.scheme !== "file" || !/\.c$/.test(editor.document.fileName)) {
    vscode.window.showWarningMessage("Select the functions to move in a .c file");
    return;
  }
  const split = require("./split");
  const document = editor.document;
  const file = document.fileName;
  const root = project.root(file);
  const source = document.getText().replace(/\n$/, "");
  const first = editor.selection.start.line;
  const last = editor.selection.end.line;
  const preview = split.preview(source, first, last);
  if (preview.error) {
    vscode.window.showWarningMessage(preview.error);
    return;
  }
  const target = await vscode.window.showInputBox({ prompt: `Move ${preview.moved.join(", ")} to`,
    value: path.posix.join(path.posix.dirname(util.relative(file, root) || "src/x.c"), `${preview.moved[0]}.c`),
    validateInput: (value) => split.resolveTarget(file, root, value.trim()).error });
  if (!target) {
    return;
  }
  if (preview.shared.length > 0) {
    const names = preview.shared.join(", ");
    const yes = `Make ${names} non-static`;
    const choice = await vscode.window.showWarningMessage(`${names} would be used by both files, so it can't stay `
      + "static (C-O3 allows 5 non-static functions per file)", { modal: true }, yes);
    if (choice !== yes) {
      return;
    }
  }
  const resolved = split.resolveTarget(file, root, target.trim());
  const existing = readOpen(resolved.target) || (fs.existsSync(resolved.target) ? util.readLines(resolved.target) : []);
  let description;
  if (existing.length === 0) {
    description = await vscode.window.showInputBox({ prompt: `Description of ${resolved.relative}` });
    if (!description) {
      return;
    }
  }
  const makefile = path.join(root, "Makefile");
  const result = split.move(source, file, root, first, last, target.trim(), { description, targetExisting: existing,
    makefileLines: fs.existsSync(makefile) ? readOpen(makefile) || util.readLines(makefile) : undefined,
    formatOptions: formatOptions() });
  if (result.error) {
    vscode.window.showWarningMessage(result.error);
    return;
  }
  await writeFiles({ [file]: result.source, [result.file]: result.target,
    ...(result.makefile ? { [makefile]: result.makefile } : {}) });
  if (result.makefileError) {
    vscode.window.showWarningMessage(result.makefileError);
  }
  vscode.window.showInformationMessage(`Moved ${result.moved.join(", ")} to ${result.relative}`);
  if (util.knownProjectHeader(root, state.get(root))) {
    const sync = require("./header_sync").run(root, { formatOptions: formatOptions(), read: readOpen, write: false });
    if (!sync.error) {
      await writeFiles({ [sync.file]: sync.lines });
    }
  }
}

function register(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand("epitech.syncHeader", syncHeader),
    vscode.commands.registerCommand("epitech.moveToHeader", moveToHeader),
    vscode.commands.registerCommand("epitech.lib", addLibCall),
    vscode.commands.registerCommand("epitech.structPtr", structPtr),
    vscode.commands.registerCommand("epitech.extract", extractFunction),
    vscode.commands.registerCommand("epitech.moveFunctions", moveFunctions),
    vscode.commands.registerCommand("epitech.addLib", addLib),
  );
}

module.exports = { register, readOpen, writeFiles, projectHeader, currentRoot, syncHeader, fs };
