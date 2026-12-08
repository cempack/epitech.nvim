// extension.js against the stand-in vscode module: activation, providers,
// commands, the sidebar, tasks and the Testing view, the way VS Code drives
// them.
"use strict";

const { tempDir } = require("./tmp");

const test = require("node:test");
const assert = require("node:assert");
const Module = require("module");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { create } = require("./fake-vscode");
const { formatText } = require("../src/format");
const data = require("../src/data");

const fake = create();
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return request === "vscode" ? "vscode" : resolve.call(this, request, ...rest);
};
require.cache.vscode = { id: "vscode", filename: "vscode", loaded: true, exports: fake.vscode };
const extension = require("../src/extension");

const has = (cmd) => spawnSync("sh", ["-c", `command -v ${cmd}`]).status === 0;
const tick = () => new Promise((resolvePromise) => setTimeout(resolvePromise, 50));
async function until(condition, label) {
  for (let i = 0; i < 80 && !condition(); i++) {
    await tick();
  }
  assert.ok(condition(), label);
}

const dir = tempDir("epitech-ext-");
process.env.EPITECH_STATE_FILE = path.join(dir, "state", "projects.json");
const context = { subscriptions: [], globalState: fake.memento };
const git = (...args) => spawnSync("git", args, { cwd: dir });

test.before(async () => {
  // A fake epiclang printing a C-F6 report for main.c.
  const fakeEpiclang = path.join(dir, "fake-epiclang");
  fs.writeFileSync(fakeEpiclang, "#!/bin/sh\necho 'main.c:3:5: warning: [Banana] [Major] no void (C-F6)' >&2\n");
  fs.chmodSync(fakeEpiclang, 0o755);
  fake.settings["diagnostics.command"] = fakeEpiclang;
  fs.writeFileSync(path.join(dir, "Makefile"), "NAME = demo\n\nSRC = main.c\n\nall:\n\ttrue\n\nre: all\n");
  git("init", "-q");
  fake.registry.openDocument = (uri) => fake.readDocument(uri.fsPath);
  await extension.activate(context);
});

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test("registers every command of package.json", () => {
  const manifest = require("../package.json");
  for (const { command } of manifest.contributes.commands) {
    assert.ok(fake.registry.commands[command], command);
  }
});

test("formats a C document like the formatter", { skip: !has("clang-format") && "needs clang-format" }, () => {
  const document = new fake.TextDocument(path.join(dir, "x.c"), "int main(){return 0;}\n");
  const edits = fake.registry.formatting[0].provideDocumentFormattingEdits(document);
  fake.apply(document, edits);
  assert.strictEqual(document.text, formatText("int main(){return 0;}\n", { styleFile: data.styleFile }));
  assert.deepStrictEqual(fake.registry.formatting[0].provideDocumentFormattingEdits(document), [], "idempotent");
});

test("Banana's reports and the hints become diagnostics, with fixes and explanations", async () => {
  const file = path.join(dir, "main.c");
  fs.writeFileSync(file, "#include <stdio.h>\n\nint main()\n{\n    int size = 4096;\n\n    return size;\n}\n");
  const document = fake.readDocument(file);
  for (const listener of fake.registry.events.open) {
    listener(document);
  }
  const banana = () => fake.registry.collections.banana.get(document.uri.toString()) || [];
  await until(() => banana().length > 0, "Banana diagnostics");
  const [diagnostic] = banana();
  assert.strictEqual(diagnostic.code.value, "C-F6");
  assert.strictEqual(diagnostic.source, "Banana");
  assert.match(String(diagnostic.code.target), /^command:epitech.explainRule/);
  const hints = fake.registry.collections.epitech.get(document.uri.toString()) || [];
  assert.deepStrictEqual(hints.map((hint) => hint.code.value), ["C-G9"]);
  assert.strictEqual(hints[0].severity, fake.vscode.DiagnosticSeverity.Hint);

  const hover = fake.registry.hovers[0].provideHover(document, new fake.vscode.Position(2, 6));
  assert.match(hover.contents.value, /C-F6 · Functions without parameters/);

  const actions = fake.registry.codeActions[0].provideCodeActions(document, new fake.vscode.Range(2, 0, 2, 0),
    { diagnostics: [diagnostic] });
  assert.deepStrictEqual(actions.map((action) => action.title),
    ["Add void (C-F6)", "Explain C-F6: Functions without parameters"]);
  assert.deepStrictEqual(actions[0].diagnostics, [diagnostic]);
  fake.apply(document, actions[0].edit.edits);
  assert.match(document.text, /int main\(void\)/);

  const macro = fake.registry.codeActions[0].provideCodeActions(document, new fake.vscode.Range(4, 0, 4, 0),
    { diagnostics: [] });
  assert.strictEqual(macro[0].title, "Extract 4096 into a macro…");
  assert.deepStrictEqual(macro[0].command.arguments.slice(1), [4, 15, "4096"]);
});

test("extracting a macro defines it in the project header and includes it", async () => {
  fs.mkdirSync(path.join(dir, "include"), { recursive: true });
  fs.writeFileSync(path.join(dir, "include", "demo.h"), "#ifndef DEMO_H_\n    #define DEMO_H_\n\n#endif\n");
  fs.writeFileSync(path.join(dir, "Makefile"), "NAME = demo\nCPPFLAGS = -I./include\n\nSRC = main.c\n\nall:\n\ttrue\n");
  git("add", "-A");
  const file = path.join(dir, "main.c");
  fs.writeFileSync(file, "int main(void)\n{\n    char buffer[4096];\n\n    return buffer[0];\n}\n");
  fake.registry.inputs.push("BUFFER_SIZE");
  fake.registry.applied = [];
  await fake.registry.commands["epitech.extractMacro"](fake.vscode.Uri.file(file), 2, 16, "4096");
  const [edit] = fake.registry.applied;
  const texts = edit.edits.map((change) => `${path.basename(change.uri.fsPath)}:${change.text}`);
  assert.deepStrictEqual(texts, ["main.c:BUFFER_SIZE",
    "demo.h:#ifndef DEMO_H_\n    #define DEMO_H_\n    #define BUFFER_SIZE 4096\n\n#endif\n",
    'main.c:#include "demo.h"\n']);
});

test("Makefiles get their checks and fixes", () => {
  const document = new fake.TextDocument(path.join(dir, "Makefile"), "NAME = demo  \n", "makefile");
  for (const listener of fake.registry.events.open) {
    listener(document);
  }
  const codes = (fake.registry.collections.epitech.get(document.uri.toString()) || []).map((d) => d.code.value || d.code);
  assert.deepStrictEqual(codes, ["C-G1", "C-G7"]);
  const titles = fake.registry.codeActions[0].provideCodeActions(document, new fake.vscode.Range(0, 0, 0, 0),
    { diagnostics: [] }).map((action) => action.title);
  assert.deepStrictEqual(titles, ["Remove trailing spaces (C-G7)", "Add the Epitech header (C-G1)"]);
});

test("meters and the file budget follow the active editor", () => {
  const document = new fake.TextDocument(path.join(dir, "meter.c"),
    "static int f(int a, int b)\n{\n    if (a) {\n        while (b) {\n            b--;\n        }\n    }\n    return a;\n}\n");
  const editor = fake.editor(document);
  fake.vscode.window.activeTextEditor = editor;
  for (const listener of fake.registry.events.active) {
    listener(editor);
  }
  const texts = fake.registry.decorations.get(document.fileName).map((item) => item.renderOptions.after.contentText);
  assert.deepStrictEqual(texts, ["6/20 lines", " · ", "2/4 args", "depth 2"]);
  assert.strictEqual(fake.status.text, "$(symbol-function) functions 1/10 · non-static 0/5");
});

test("ignoring a file silences it", async () => {
  const file = path.join(dir, "meter.c");
  const editor = fake.vscode.window.activeTextEditor;
  assert.strictEqual(editor.document.fileName, file);
  await fake.registry.commands["epitech.ignoreFile"]();
  fake.registry.events.active.forEach((listener) => listener(editor));
  assert.deepStrictEqual(fake.registry.decorations.get(file), []);
  await fake.registry.commands["epitech.unignoreFile"]();
  fake.registry.events.active.forEach((listener) => listener(editor));
  assert.ok(fake.registry.decorations.get(file).length > 0);
});

test("inserts a header and a guard", async () => {
  const document = new fake.TextDocument(path.join(dir, "include", "my_lib.h"), "#pragma once\n\nint f(void);\n");
  fake.vscode.window.activeTextEditor = fake.editor(document);
  fake.registry.inputs.push("demo", "Library");
  await fake.registry.commands["epitech.insertHeader"]();
  assert.deepStrictEqual(document.text.split("\n").slice(0, 7), ["/*", `** EPITECH PROJECT, ${new Date().getFullYear()}`,
    "** demo", "** File description:", "** Library", "*/", ""]);
  await fake.registry.commands["epitech.insertGuard"]();
  assert.deepStrictEqual(document.text.split("\n").slice(6), ["", "#ifndef MY_LIB_H_", "    #define MY_LIB_H_", "",
    "int f(void);", "", "#endif", ""]);
});

test("the project check fills the sidebar by rule", async () => {
  fs.writeFileSync(path.join(dir, "main.o"), "");
  fs.writeFileSync(path.join(dir, "BadName.c"), "int f(void)\n{\n    return 0;\n}\n");
  git("add", "-A");
  fake.vscode.window.activeTextEditor = undefined;
  fake.vscode.workspace.workspaceFolders = [{ uri: fake.vscode.Uri.file(dir) }];
  await fake.registry.commands["epitech.checkProject"]();
  const tree = fake.registry.trees["epitech.checkView"];
  const rulesShown = tree.getChildren().map((node) => node.code);
  for (const code of ["C-O1", "C-F6", "C-O4"]) {
    assert.ok(rulesShown.includes(code), `${code} in ${rulesShown}`);
  }
  const o1 = tree.getChildren().find((node) => node.code === "C-O1");
  const item = tree.getTreeItem(tree.getChildren(o1)[0]);
  assert.strictEqual(item.description, "main.o:1");
  assert.match(fake.registry.checkStatus.text, /major/);
});

test("a project check clears the files that came out clean", async () => {
  const clean = fake.vscode.Uri.file(path.join(dir, "BadName.c"));
  fake.registry.collectionApis.banana.set(clean, [new fake.vscode.Diagnostic(new fake.vscode.Range(0, 0, 0, 1),
    "old report")]);
  await fake.registry.commands["epitech.checkProject"]();
  assert.strictEqual(fake.registry.collectionApis.banana.get(clean), undefined);
});

test("the project check honours the silenced files and makefile.enabled", async () => {
  const key = "epitech.ignored";
  const shown = () => fake.registry.trees["epitech.checkView"].getChildren().map((node) => node.code);
  const files = () => fake.registry.trees["epitech.checkView"].getChildren().flatMap((node) => node.entries)
    .map((found) => path.relative(dir, found.file));
  await fake.registry.commands["epitech.checkProject"]();
  assert.ok(shown().includes("C-O4") && files().includes("Makefile"), `before: ${shown()} ${files()}`);
  await fake.memento.update(key, { [dir]: { project: false, files: ["BadName.c"] } });
  fake.settings["makefile.enabled"] = false;
  try {
    await fake.registry.commands["epitech.checkProject"]();
    assert.ok(!files().includes("BadName.c") && !files().includes("Makefile"), `${files()}`);
    assert.ok(shown().includes("C-O1"), "the rest is still checked");
    await fake.memento.update(key, { [dir]: { project: true, files: [] } });
    await fake.registry.commands["epitech.checkProject"]();
    assert.deepStrictEqual(shown(), [], "a silenced project has nothing");
  } finally {
    delete fake.settings["makefile.enabled"];
    await fake.memento.update(key, undefined);
  }
});

test("an #include goes right after a header, or after its blank line", () => {
  const head = ["/*", "** EPITECH PROJECT, 2026", "** demo", "** File description:", "** demo", "*/"];
  assert.strictEqual(extension.includeRow([...head, "int main(void)"]), 6);
  assert.strictEqual(extension.includeRow([...head, "", "int main(void)"]), 7);
  assert.strictEqual(extension.includeRow(["", ...head, "int main(void)"]), 7);
});

test("untrack stops when git rm --cached fails", async () => {
  const repoDir = tempDir("epitech-untrack-");
  const run = (...args) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repoDir });
  fs.writeFileSync(path.join(repoDir, "main.o"), "a");
  run("init", "-q");
  run("add", "-A");
  run("commit", "-q", "-m", "x");
  // Staged content unlike both HEAD and the file: git rm --cached refuses.
  fs.writeFileSync(path.join(repoDir, "main.o"), "b");
  run("add", "main.o");
  fs.writeFileSync(path.join(repoDir, "main.o"), "c");
  const folders = fake.vscode.workspace.workspaceFolders;
  fake.vscode.workspace.workspaceFolders = [{ uri: fake.vscode.Uri.file(repoDir) }];
  fake.vscode.window.activeTextEditor = undefined;
  fake.registry.messages = [];
  await fake.registry.commands["epitech.untrack"]();
  assert.strictEqual(fs.existsSync(path.join(repoDir, ".gitignore")), false, ".gitignore untouched");
  assert.match(fake.registry.messages.pop().text, /git rm --cached failed/);
  fake.vscode.workspace.workspaceFolders = folders;
  fs.rmSync(repoDir, { recursive: true });
});

test("make targets become tasks", () => {
  fs.writeFileSync(path.join(dir, "Makefile"), "NAME = demo\n\nall:\n\ttrue\n\nre: fclean all\n\nfclean:\n\ttrue\n");
  const tasks = fake.registry.taskProviders.epitech.provideTasks();
  assert.deepStrictEqual(tasks.map((task) => task.name), ["make", "make re", "make fclean"]);
  assert.deepStrictEqual(tasks[1].execution.args, ["re"]);
  assert.deepStrictEqual(tasks[1].problemMatchers, ["$gcc"]);
});

test("Criterion tests show up in the Testing view and run", async () => {
  const project = path.join(dir, "tested");
  fs.mkdirSync(path.join(project, "tests"), { recursive: true });
  const testFile = path.join(project, "tests", "test_demo.c");
  fs.writeFileSync(testFile, "#include <criterion/criterion.h>\n\nTest(demo, works)\n{\n}\n\nTest(demo, breaks)\n{\n}\n");
  // A stand-in for a Criterion binary: one failure, one pass.
  fs.writeFileSync(path.join(project, "Makefile"), [
    "unit_tests:", "\tprintf '#!/bin/sh\\n' > unit_tests",
    "\tprintf 'echo \"[RUN ] demo::works\"\\necho \"[PASS] demo::works: (0.00s)\"\\n' >> unit_tests",
    "\tprintf 'echo \"[----] tests/test_demo.c:8: Assertion Failed\"\\necho \"[FAIL] demo::breaks: (0.00s)\"\\n' >> unit_tests",
    "\tprintf 'echo \"[====] Synthesis: Tested: 2 | Passing: 1 | Failing: 1 | Crashing: 0\"\\n' >> unit_tests",
    "\tchmod +x unit_tests", "", "fclean:", "\trm -f unit_tests", ""].join("\n"));
  fake.registry.files = [testFile];
  const [controller] = fake.registry.controllers;
  await controller.resolveHandler();
  const [fileItem] = [...controller.items].map(([, item]) => item);
  assert.deepStrictEqual([...fileItem.children].map(([, item]) => item.label), ["demo::works", "demo::breaks"]);
  const run = controller.profiles.find((profile) => profile.name === "Run");
  await run.handler({ include: [fileItem] }, { isCancellationRequested: false });
  const results = fake.registry.lastRun.results;
  assert.strictEqual(results["demo::works"], "passed");
  const [message] = results["demo::breaks"].failed;
  assert.strictEqual(message.message, "Assertion Failed");
  assert.strictEqual(message.location.range.line, 7);
  assert.ok(!fs.existsSync(path.join(project, "unit_tests")), "make fclean ran after the tests");
});

test("explains a rule in a preview", async () => {
  fake.vscode.window.activeTextEditor = undefined;
  fake.registry.picks.push((items) => items.find((item) => item.label === "C-L1"));
  await fake.registry.commands["epitech.explainRule"]();
  assert.strictEqual(fake.registry.executed[0], "markdown.showPreviewToSide");
  assert.match(fake.registry.content["epitech-rule"].provideTextDocumentContent(fake.registry.executed[1]),
    /^\*\*C-L1 · Code line content/);
  await fake.registry.commands["epitech.explainRule"]("C-F4");
  assert.strictEqual(fake.registry.executed[1].path, "C-F4.md");
});

test("creates a new project and a new file", async () => {
  const project = path.join(dir, "fresh");
  fs.mkdirSync(project);
  fake.vscode.window.activeTextEditor = undefined;
  fake.vscode.workspace.workspaceFolders = [{ uri: fake.vscode.Uri.file(project) }];
  fake.registry.inputs.push("my_ls");
  fake.registry.picks.push((items) => [items[4]]);
  await fake.registry.commands["epitech.newProject"]();
  assert.match(fs.readFileSync(path.join(project, "Makefile"), "utf8"), /LDLIBS = -lmy -lm/);
  assert.ok(fs.existsSync(path.join(project, ".git")), "git init");
  assert.strictEqual(fake.registry.shown.fsPath, path.join(project, "src", "main.c"));
  fake.registry.inputs.push("src/parse_args.c", "Argument parsing");
  await fake.registry.commands["epitech.newFile"]();
  assert.match(fs.readFileSync(path.join(project, "Makefile"), "utf8"), /src\/print_error.c \\\n\t\tsrc\/parse_args.c\n/);
});

test("sets up bootstrap/ from the project or from inside it", async () => {
  const repo = path.join(dir, "organized");
  fs.mkdirSync(repo);
  spawnSync("git", ["init", "-q"], { cwd: repo });
  fake.vscode.window.activeTextEditor = undefined;
  fake.vscode.workspace.workspaceFolders = [{ uri: fake.vscode.Uri.file(repo) }];
  await fake.registry.commands["epitech.newBootstrap"]();
  const main = path.join(repo, "bootstrap", "src", "main.c");
  assert.strictEqual(fake.registry.shown.fsPath, main);
  assert.match(fs.readFileSync(path.join(repo, "bootstrap", "Makefile"), "utf8"), /NAME = bootstrap\n/);
  // From bootstrap/src/main.c: the same bootstrap, rewritten when asked.
  fs.writeFileSync(main, "changed\n");
  fake.vscode.window.activeTextEditor = fake.editor(fake.readDocument(main));
  await fake.registry.commands["epitech.newBootstrap"]();
  assert.ok(!fs.existsSync(path.join(repo, "bootstrap", "bootstrap")), "no bootstrap/ inside bootstrap/");
  assert.match(fs.readFileSync(main, "utf8"), /int main\(void\)/);
});

test("a new file goes to the project it's typed into, in a repository holding several", async () => {
  const repo = path.join(dir, "mysudo");
  for (const sub of ["bootstrap", "sudo"]) {
    fs.mkdirSync(path.join(repo, sub, "src"), { recursive: true });
    fs.writeFileSync(path.join(repo, sub, "Makefile"), `NAME = ${sub}\n\nSRC = src/main.c\n`);
  }
  spawnSync("git", ["init", "-q"], { cwd: repo });
  fake.vscode.window.activeTextEditor = undefined;
  fake.vscode.workspace.workspaceFolders = [{ uri: fake.vscode.Uri.file(repo) }];
  // Two projects and no file open: it asks which one.
  fake.registry.picks.push((items) => {
    assert.deepStrictEqual(items.map((item) => item.label), ["bootstrap", "sudo"]);
    return items[0];
  });
  fake.registry.inputs.push("src/exec.c", "Execution");
  await fake.registry.commands["epitech.newFile"]();
  assert.ok(fs.existsSync(path.join(repo, "bootstrap", "src", "exec.c")));
  assert.match(fs.readFileSync(path.join(repo, "bootstrap", "Makefile"), "utf8"), /src\/exec.c/);
  assert.match(fs.readFileSync(path.join(repo, "bootstrap", "src", "exec.c"), "utf8"), /\*\* bootstrap\n/);
  // A file of one project open, a path typed into the other: the other's.
  fake.vscode.window.activeTextEditor = fake.editor(fake.readDocument(path.join(repo, "bootstrap", "Makefile")));
  fake.registry.inputs.push("../sudo/src/run.c", "Run");
  await fake.registry.commands["epitech.newFile"]();
  assert.match(fs.readFileSync(path.join(repo, "sudo", "Makefile"), "utf8"), /SRC = src\/main.c \\\n\t\tsrc\/run.c/);
  assert.doesNotMatch(fs.readFileSync(path.join(repo, "bootstrap", "Makefile"), "utf8"), /run.c/);
});

test("the extension updates itself from the latest release", async () => {
  const update = require("../src/update");
  const executed = [];
  const execute = fake.vscode.commands.executeCommand;
  const installed = [];
  fake.vscode.commands.executeCommand = async (...args) => {
    executed.push(args);
    if (args[0] === "workbench.extensions.installExtension") {
      installed.push(fs.readFileSync(args[1].fsPath, "utf8"));
    }
  };
  update.setFetch(async (url) => (url === update.RELEASES
    ? { ok: true, json: async () => [{ tag_name: "vscode-v9.9.9",
      assets: [{ name: "epitech.vsix", browser_download_url: "https://example/epitech.vsix" }] }] }
    : { ok: true, arrayBuffer: async () => Buffer.from("vsix") }));
  const updateContext = { ...context, extension: { packageJSON: { version: "0.1.0" } } };
  await extension.checkForUpdates(updateContext, false);
  const install = executed.find((args) => args[0] === "workbench.extensions.installExtension");
  assert.ok(install, "installed");
  assert.deepStrictEqual(installed, ["vsix"]);
  assert.strictEqual(fs.existsSync(install[1].fsPath), false, "the download is removed afterwards");
  assert.ok(executed.some((args) => args[0] === "workbench.action.reloadWindow"), "offered a reload");
  // Up to date: nothing installed, and it says so.
  executed.length = 0;
  fake.registry.messages = [];
  await extension.checkForUpdates({ ...context, extension: { packageJSON: { version: "9.9.9" } } }, false);
  assert.strictEqual(executed.length, 0);
  assert.match(fake.registry.messages.pop().text, /up to date \(9.9.9\)/);
  fake.vscode.commands.executeCommand = execute;
});

// Last: it activates the extension again, without its parser.
// A project of its own under dir: { path: text }.
function subProject(name, files) {
  const root = path.join(dir, name);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  spawnSync("git", ["add", "-A", "."], { cwd: root });
  return root;
}

test("syncs the header's prototypes, asking for the directories once", async () => {
  const root = subProject("synced", {
    "Makefile": "NAME = synced\n",
    "include/synced.h": "#ifndef SYNCED_H_\n    #define SYNCED_H_\n\nint gone(void);\n\n#endif\n",
    "src/run.c": "int run(int flags)\n{\n    return flags;\n}\n",
  });
  const document = fake.readDocument(path.join(root, "src", "run.c"));
  fake.vscode.window.activeTextEditor = fake.editor(document);
  fake.registry.inputs.push("src");
  await fake.registry.commands["epitech.syncHeader"]();
  assert.match(fs.readFileSync(path.join(root, "include", "synced.h"), "utf8"), /int gone\(void\);\n\nint run\(int flags\);\n/);
  assert.match(fake.registry.messages.at(-1).text, /include\/synced.h: 1 added · 0 changed · 0 removed/);
  await fake.registry.commands["epitech.syncHeader"]();
  assert.match(fake.registry.messages.at(-1).text, /0 added · 0 changed · 0 removed/, "no question the second time");
});

test("moves a macro to its header from the light bulb", async () => {
  const root = subProject("moved", {
    "Makefile": "NAME = moved\nCPPFLAGS = -I./include\n",
    "include/point.h": "#ifndef POINT_H_\n    #define POINT_H_\n\nint other(void);\n\n#endif\n",
    "src/point.c": "#define ORIGIN 0\n\nint other(void)\n{\n    return ORIGIN;\n}\n",
  });
  const document = fake.readDocument(path.join(root, "src", "point.c"));
  const actions = fake.registry.codeActions[0].provideCodeActions(document, new fake.vscode.Range(0, 0, 0, 0),
    { diagnostics: [] });
  const move = actions.find((action) => action.title === "Move to include/point.h (C-H1)");
  assert.ok(move, actions.map((action) => action.title).join(" | "));
  await fake.registry.commands[move.command.command](...move.command.arguments);
  assert.strictEqual(fs.readFileSync(path.join(root, "src", "point.c"), "utf8"),
    '#include "point.h"\n\nint other(void)\n{\n    return ORIGIN;\n}\n');
  assert.match(fs.readFileSync(path.join(root, "include", "point.h"), "utf8"), /    #define ORIGIN 0\n\nint other/);
});

test("adds libmy functions from a pick and from a call", async () => {
  const scaffold = require("../src/scaffold");
  const names = Object.keys(scaffold.catalog()).sort();
  const root = subProject("withlib", {
    "Makefile": "NAME = withlib\nCPPFLAGS = -I./include\n",
    "src/main.c": `int main(void)\n{\n    ${names[1]}(0);\n    return 0;\n}\n`,
  });
  const document = fake.readDocument(path.join(root, "src", "main.c"));
  fake.vscode.window.activeTextEditor = fake.editor(document);
  fake.registry.picks.push((items) => [items.find((item) => item.label === names[0])]);
  await fake.registry.commands["epitech.addLib"]();
  assert.ok(fs.existsSync(path.join(root, "lib", "my", `${names[0]}.c`)), names[0]);
  const actions = fake.registry.codeActions[0].provideCodeActions(document, new fake.vscode.Range(2, 0, 2, 0),
    { diagnostics: [] });
  const add = actions.find((action) => action.title === `Add ${names[1]} to lib/my`);
  assert.ok(add, actions.map((action) => action.title).join(" | "));
  await fake.registry.commands[add.command.command](...add.command.arguments);
  assert.ok(fs.existsSync(path.join(root, "lib", "my", `${names[1]}.c`)), names[1]);
  assert.match(fs.readFileSync(path.join(root, "src", "main.c"), "utf8"), /^#include "my.h"\n/);
});

const STRUCT_PROJECT = {
  "Makefile": "NAME = shapes\n",
  "include/shapes.h": "#ifndef SHAPES_H_\n    #define SHAPES_H_\n\ntypedef struct point_s {\n    int x;\n} point_t;\n\n"
    + "int get_x(point_t point);\n\n#endif\n",
  "src/shapes.c": "#include \"shapes.h\"\n\nint get_x(point_t point)\n{\n    return point.x;\n}\n",
  "src/main.c": "#include \"shapes.h\"\n\nint main(void)\n{\n    point_t p = {1};\n\n    return get_x(p);\n}\n",
};

test("passes a struct by pointer across files", async () => {
  const root = subProject("shapes", STRUCT_PROJECT);
  const document = fake.readDocument(path.join(root, "src", "shapes.c"));
  const actions = fake.registry.codeActions[0].provideCodeActions(document, new fake.vscode.Range(2, 0, 2, 0),
    { diagnostics: [] });
  const pass = actions.find((action) => action.title === "Pass point by pointer (C-F7)");
  assert.ok(pass, actions.map((action) => action.title).join(" | "));
  fake.registry.applied = [];
  await fake.registry.commands[pass.command.command](...pass.command.arguments);
  const texts = fake.registry.applied[0].edits.map((change) => `${path.basename(change.uri.fsPath)}:${change.text}`)
    .sort();
  assert.deepStrictEqual(texts, ["main.c:&", "shapes.c:->", "shapes.c:point_t const *point",
    "shapes.h:point_t const *point"]);
});

test("extracts a selection into a function named in an input box", async () => {
  const root = subProject("extracted", {
    "Makefile": "NAME = extracted\n",
    "src/main.c": "int main(void)\n{\n    int a = 1;\n\n    a += 2;\n    a *= 3;\n    return a;\n}\n",
  });
  const document = fake.readDocument(path.join(root, "src", "main.c"));
  const provider = fake.registry.codeActions[0];
  const none = provider.provideCodeActions(document, new fake.vscode.Range(4, 4, 4, 4), { diagnostics: [] });
  assert.ok(!none.some((action) => action.kind === "refactor.extract"));
  const actions = provider.provideCodeActions(document, new fake.vscode.Range(4, 0, 6, 0), { diagnostics: [] });
  const extract = actions.find((action) => action.title === "Extract to a function… (C-F4)");
  assert.ok(extract, actions.map((action) => action.title).join(" | "));
  fake.registry.inputs.push("grow");
  fake.registry.applied = [];
  await fake.registry.commands[extract.command.command](...extract.command.arguments);
  assert.match(fake.registry.applied[0].edits[0].text, /^static void grow\(int \*a\)\n\{\n {4}\*a \+= 2;/);
  assert.match(fake.registry.applied[0].edits[0].text, /\n {4}grow\(&a\);\n {4}return a;/);
});

test("moves the selected functions to another file", async () => {
  const root = subProject("splitted", {
    "Makefile": "NAME = splitted\nSRC = src/main.c\n",
    "include/splitted.h": "#ifndef SPLITTED_H_\n    #define SPLITTED_H_\n\n#endif\n",
    "src/main.c": "#include \"splitted.h\"\n\nint twice(int x)\n{\n    return x * 2;\n}\n\nint main(void)\n{\n"
      + "    return twice(0);\n}\n",
  });
  const document = fake.readDocument(path.join(root, "src", "main.c"));
  const editor = fake.editor(document);
  editor.selection = new fake.vscode.Range(2, 0, 5, 1);
  fake.vscode.window.activeTextEditor = editor;
  fake.registry.inputs.push("src/twice.c", "Doubling");
  await fake.registry.commands["epitech.moveFunctions"]();
  const moved = fs.readFileSync(path.join(root, "src", "twice.c"), "utf8");
  assert.match(moved, /Doubling\n\*\/\n\n#include "splitted.h"\n\nint twice\(int x\)/);
  assert.match(fs.readFileSync(path.join(root, "Makefile"), "utf8"), /src\/twice\.c/);
  assert.match(fs.readFileSync(path.join(root, "include", "splitted.h"), "utf8"), /int twice\(int x\);/);
});

test("without the C parser, every command is still there", async () => {
  const parser = require("../src/parser");
  const init = parser.init;
  parser.init = async () => {
    throw new Error("no wasm");
  };
  fake.registry.commands = {};
  await extension.activate({ subscriptions: [], globalState: fake.memento });
  parser.init = init;
  for (const { command } of require("../package.json").contributes.commands) {
    assert.ok(fake.registry.commands[command], command);
  }
  fake.registry.messages = [];
  await fake.registry.commands["epitech.checkProject"]();
  assert.match(fake.registry.messages.pop().text, /the C parser didn't load \(no wasm\)/);
});
