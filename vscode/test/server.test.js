// The language server Zed runs, driven over stdio like an editor would:
// diagnostics, formatting, inlay hints, hover, code actions and commands.
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const rpc = require("vscode-jsonrpc/node");

const has = (cmd) => spawnSync("sh", ["-c", `command -v ${cmd}`]).status === 0;
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "epitech-lsp-")));
const uriOf = (file) => "file://" + file;

let child;
let connection;
let stderr = "";
let exited;
const diagnostics = new Map();
const applied = [];
const messages = [];
const shown = [];

function waitFor(condition, label, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      const value = condition();
      if (value) {
        resolve(value);
      } else if (exited || Date.now() - started > timeout) {
        reject(new Error(`timed out: ${label}. ${exited || stderr.slice(-2000)}`));
      } else {
        setTimeout(tick, 25);
      }
    };
    tick();
  });
}

function open(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  connection.sendNotification("textDocument/didOpen", { textDocument: { uri: uriOf(file), languageId: "c", version: 1,
    text } });
}

test.before(async () => {
  // A fake epiclang reporting one C-F6.
  const fake = path.join(dir, "fake-epiclang");
  fs.writeFileSync(fake, "#!/bin/sh\nfor f; do :; done\n"
    + "echo \"$f:3:5: warning: [Banana] [Major] function without parameter (C-F6)\" >&2\n");
  fs.chmodSync(fake, 0o755);
  fs.writeFileSync(path.join(dir, "Makefile"), "NAME = demo\n\nSRC = src/main.c\n\nall:\n\ttrue\n");
  spawnSync("git", ["init", "-q"], { cwd: dir });
  child = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js"), "--stdio"], {
    env: { ...process.env, XDG_STATE_HOME: path.join(dir, "state") },
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  child.on("exit", (code, signal) => {
    exited = `server exited (${code ?? signal}): ${stderr.slice(-2000)}`;
  });
  const raw = rpc.createMessageConnection(new rpc.StreamMessageReader(child.stdout),
    new rpc.StreamMessageWriter(child.stdin));
  // Requests fail after 15 s or as soon as the server dies, never hang.
  connection = Object.create(raw);
  connection.sendRequest = (method, params) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${method} timed out. ${exited || stderr.slice(-2000)}`)), 15000);
    const poll = setInterval(() => exited && reject(new Error(exited)), 50);
    raw.sendRequest(method, params).then(resolve, reject).finally(() => {
      clearTimeout(timer);
      clearInterval(poll);
    });
  });
  connection.onNotification("textDocument/publishDiagnostics", (params) => diagnostics.set(params.uri, params.diagnostics));
  connection.onNotification("window/showMessage", (params) => messages.push(params.message));
  connection.onNotification("window/logMessage", () => {});
  connection.onRequest("workspace/applyEdit", (params) => {
    applied.push(params.edit);
    return { applied: true };
  });
  connection.onRequest("window/showDocument", (params) => {
    shown.push(params.uri);
    return { success: true };
  });
  connection.onRequest("window/showMessageRequest", (params) => {
    messages.push(params.message);
    return null;
  });
  connection.onRequest("window/workDoneProgress/create", () => null);
  connection.onRequest("workspace/configuration", () => [null]);
  raw.listen();
  const result = await connection.sendRequest("initialize", { processId: process.pid, rootUri: uriOf(dir),
    capabilities: { window: { workDoneProgress: true, showDocument: { support: true } } },
    initializationOptions: { diagnostics: { command: fake } } });
  assert.strictEqual(result.serverInfo.name, "epitech");
  connection.sendNotification("initialized", {});
});

test.after(() => {
  connection.dispose();
  child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

const MAIN = "#include <unistd.h>\n\nint print_help()\n{\n    char buffer[4096];\n\n    return write(1, buffer, 0);\n}\n";

test("reports Banana and the hints, explained on hover", async () => {
  const file = path.join(dir, "src", "main.c");
  open(file, MAIN);
  const list = await waitFor(() => {
    const found = diagnostics.get(uriOf(file));
    return found && found.some((item) => item.source === "Banana") && found;
  }, "Banana's report");
  const codes = list.map((item) => `${item.source}:${item.code}`);
  assert.ok(codes.includes("Banana:C-F6"), codes.join(" "));
  assert.ok(codes.includes("epitech:C-G9"), codes.join(" "));
  const hover = await connection.sendRequest("textDocument/hover", { textDocument: { uri: uriOf(file) },
    position: { line: 2, character: 6 } });
  assert.match(hover.contents.value, /\*\*C-F6 · /);
});

test("shows the meters as inlay hints", async () => {
  const file = path.join(dir, "src", "main.c");
  const inlays = await connection.sendRequest("textDocument/inlayHint", { textDocument: { uri: uriOf(file) },
    range: { start: { line: 0, character: 0 }, end: { line: 20, character: 0 } } });
  const labels = inlays.map((inlay) => `${inlay.position.line}:${inlay.label}`);
  assert.ok(labels.some((label) => /^2:.*lines/.test(label)), labels.join(" | "));
  assert.ok(labels.some((label) => /^0:functions 1\/10/.test(label)), labels.join(" | "));
});

test("formats like the extension", { skip: !has("clang-format") && "needs clang-format" }, async () => {
  const file = path.join(dir, "src", "ugly.c");
  open(file, "int main(void){return 0;}\n");
  const edits = await connection.sendRequest("textDocument/formatting", { textDocument: { uri: uriOf(file) },
    options: { tabSize: 4, insertSpaces: true } });
  assert.strictEqual(edits.length, 1);
  assert.match(edits[0].newText, /^int main\(void\)\n\{\n    return 0;\n\}\n$/);
});

test("offers fixes and source actions, and runs their commands", async () => {
  const file = path.join(dir, "src", "main.c");
  const actions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(file) },
    range: { start: { line: 2, character: 0 }, end: { line: 2, character: 0 } },
    context: { diagnostics: diagnostics.get(uriOf(file)).filter((item) => item.range.start.line === 2) } });
  const titles = actions.map((action) => action.title);
  assert.ok(titles.includes("Add void (C-F6)") || titles.some((title) => /void/.test(title)), titles.join(" | "));
  assert.ok(titles.includes("Add the Epitech header (C-G1)"), titles.join(" | "));
  assert.ok(titles.includes("Epitech: set up bootstrap/"), titles.join(" | "));
  const voidAction = actions.find((action) => /void/i.test(action.title) && action.edit);
  assert.ok(voidAction, titles.join(" | "));
  assert.ok(voidAction.edit.changes[uriOf(file)].some((change) => change.newText.includes("void")));

  const macroActions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(file) },
    range: { start: { line: 4, character: 0 }, end: { line: 4, character: 0 } }, context: { diagnostics: [] } });
  const extract = macroActions.find((action) => /^Extract 4096 into a macro BUFFER_SIZE/.test(action.title));
  assert.ok(extract, macroActions.map((action) => action.title).join(" | "));
  await connection.sendRequest("workspace/executeCommand", extract.command);
  const change = applied.pop();
  assert.deepStrictEqual(change.changes[uriOf(file)][0].newText, "BUFFER_SIZE");
  const headerUri = uriOf(path.join(dir, "include", "demo.h"));
  assert.match(change.changes[headerUri][0].newText, /#define BUFFER_SIZE 4096/);

  const headerAction = actions.find((action) => action.title === "Add the Epitech header (C-G1)");
  await connection.sendRequest("workspace/executeCommand", headerAction.command);
  assert.match(applied.pop().changes[uriOf(file)][0].newText, /^\/\*\n\*\* EPITECH PROJECT, \d+\n\*\* demo\n\*\* File description:\n\*\* Main\n\*\/\n/);

  const bootstrap = actions.find((action) => action.title === "Epitech: set up bootstrap/");
  await connection.sendRequest("workspace/executeCommand", bootstrap.command);
  assert.ok(fs.existsSync(path.join(dir, "bootstrap", "src", "main.c")));
  assert.strictEqual(shown.pop(), uriOf(path.join(dir, "bootstrap", "src", "main.c")));
});

test("guards headers and creates projects", async () => {
  const headerFile = path.join(dir, "include", "x.h");
  open(headerFile, "int f(void);\n");
  const actions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(headerFile) },
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, context: { diagnostics: [] } });
  const guard = actions.find((action) => action.title === "Add an include guard (C-H2)");
  assert.match(guard.edit.changes[uriOf(headerFile)][0].newText, /#ifndef X_H_/);

  const fresh = path.join(dir, "fresh", "notes.c");
  open(fresh, "int main(void)\n{\n    return 0;\n}\n");
  const freshActions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(fresh) },
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, context: { diagnostics: [] } });
  // fresh/ sits in the demo repository, whose root has a Makefile: no project offer.
  assert.ok(!freshActions.some((action) => /create the project/.test(action.title)));
});

test("silences and restores warnings per file", async () => {
  const file = path.join(dir, "src", "main.c");
  await connection.sendRequest("workspace/executeCommand", { command: "epitech.ignore",
    arguments: [uriOf(file), "file", true] });
  await waitFor(() => (diagnostics.get(uriOf(file)) || []).length === 0, "silenced");
  await connection.sendRequest("workspace/executeCommand", { command: "epitech.ignore",
    arguments: [uriOf(file), "file", false] });
  await waitFor(() => (diagnostics.get(uriOf(file)) || []).length > 0, "back on");
});

test("a project check clears the files that came out clean", async () => {
  const file = path.join(dir, "src", "closed.c");
  fs.writeFileSync(file, "int closed(void)\n{\n    return 0;\n}\n");
  spawnSync("git", ["add", "-A"], { cwd: dir });
  await connection.sendRequest("workspace/executeCommand", { command: "epitech.checkProject",
    arguments: [uriOf(file)] });
  await waitFor(() => (diagnostics.get(uriOf(file)) || []).some((item) => item.source === "Banana"), "reported");
  // Gone from the index: the next check has nothing to say about it.
  spawnSync("git", ["rm", "-q", "--cached", "src/closed.c"], { cwd: dir });
  await connection.sendRequest("workspace/executeCommand", { command: "epitech.checkProject",
    arguments: [uriOf(file)] });
  await waitFor(() => (diagnostics.get(uriOf(file)) || []).length === 0, "cleared");
});

// A project of its own under dir, its files added to git.
function subProject(name, files) {
  const root = path.join(dir, name);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  spawnSync("git", ["add", "-A"], { cwd: dir });
  return root;
}

async function sourceAction(file, title) {
  const actions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(file) },
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
    context: { diagnostics: [], only: ["source"] } });
  const found = actions.find((action) => title.test(action.title));
  assert.ok(found, `${title}: ${actions.map((action) => action.title).join(" | ")}`);
  return found;
}

test("syncs the header's prototypes from a source action", async () => {
  const root = subProject("synced", {
    "Makefile": "NAME = synced\n",
    "include/synced.h": "#ifndef SYNCED_H_\n    #define SYNCED_H_\n\n#endif\n",
    "src/run.c": "int run(int flags)\n{\n    return flags;\n}\n",
  });
  const file = path.join(root, "src", "run.c");
  open(file, fs.readFileSync(file, "utf8"));
  const action = await sourceAction(file, /sync the header's prototypes/);
  await connection.sendRequest("workspace/executeCommand", action.command);
  assert.match(fs.readFileSync(path.join(root, "include", "synced.h"), "utf8"), /int run\(int flags\);/);
  await waitFor(() => messages.some((message) => /include\/synced.h: 1 added/.test(message)), "summary");
});

test("moves a macro to its header from a code action", async () => {
  const root = subProject("moved", {
    "Makefile": "NAME = moved\nCPPFLAGS = -I./include\n",
    "include/point.h": "#ifndef POINT_H_\n    #define POINT_H_\n\n#endif\n",
    "src/point.c": "#define ORIGIN 0\n\nint get_origin(void)\n{\n    return ORIGIN;\n}\n",
  });
  const file = path.join(root, "src", "point.c");
  open(file, fs.readFileSync(file, "utf8"));
  const actions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(file) },
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, context: { diagnostics: [] } });
  const move = actions.find((action) => action.title === "Move to include/point.h (C-H1)");
  assert.ok(move, actions.map((action) => action.title).join(" | "));
  applied.length = 0;
  await connection.sendRequest("workspace/executeCommand", move.command);
  const changes = applied[0].changes;
  assert.match(changes[uriOf(file)][0].newText, /^#include "point.h"\n/);
  assert.match(fs.readFileSync(path.join(root, "include", "point.h"), "utf8"), /#define ORIGIN 0/);
});

test("adds a missing libmy function from its call", async () => {
  await require("../src/parser").init();
  const name = Object.keys(require("../src/scaffold").catalog()).sort()[0];
  const root = subProject("withlib", {
    "Makefile": "NAME = withlib\nCPPFLAGS = -I./include\n",
    "src/main.c": `int main(void)\n{\n    ${name}(0);\n    return 0;\n}\n`,
  });
  const file = path.join(root, "src", "main.c");
  open(file, fs.readFileSync(file, "utf8"));
  const actions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(file) },
    range: { start: { line: 2, character: 0 }, end: { line: 2, character: 0 } }, context: { diagnostics: [] } });
  const add = actions.find((action) => action.title === `Add ${name} to lib/my`);
  assert.ok(add, actions.map((action) => action.title).join(" | "));
  applied.length = 0;
  await connection.sendRequest("workspace/executeCommand", add.command);
  assert.ok(fs.existsSync(path.join(root, "lib", "my", `${name}.c`)));
  assert.match(applied[0].changes[uriOf(file)][0].newText, /^#include "my.h"\n/);
});

test("passes a struct by pointer across files", async () => {
  const root = subProject("shapes", {
    "Makefile": "NAME = shapes\n",
    "include/shapes.h": "#ifndef SHAPES_H_\n    #define SHAPES_H_\n\ntypedef struct point_s {\n    int x;\n} point_t;"
      + "\n\nint get_x(point_t point);\n\n#endif\n",
    "src/shapes.c": "#include \"shapes.h\"\n\nint get_x(point_t point)\n{\n    return point.x;\n}\n",
    "src/main.c": "#include \"shapes.h\"\n\nint main(void)\n{\n    point_t p = {1};\n\n    return get_x(p);\n}\n",
  });
  const file = path.join(root, "src", "shapes.c");
  open(file, fs.readFileSync(file, "utf8"));
  const actions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(file) },
    range: { start: { line: 2, character: 0 }, end: { line: 2, character: 0 } }, context: { diagnostics: [] } });
  const pass = actions.find((action) => action.title === "Pass point by pointer (C-F7)");
  assert.ok(pass, actions.map((action) => action.title).join(" | "));
  applied.length = 0;
  await connection.sendRequest("workspace/executeCommand", pass.command);
  const files = Object.keys(applied[0].changes).map((uri) => path.basename(uri)).sort();
  assert.deepStrictEqual(files, ["main.c", "shapes.c", "shapes.h"]);
});

test("extracts a selection into a function with a free name", async () => {
  const root = subProject("extracted", {
    "Makefile": "NAME = extracted\n",
    "src/main.c": "int main(void)\n{\n    int a = 1;\n\n    a += 2;\n    a *= 3;\n    return a;\n}\n",
  });
  const file = path.join(root, "src", "main.c");
  open(file, fs.readFileSync(file, "utf8"));
  const actions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(file) },
    range: { start: { line: 4, character: 0 }, end: { line: 6, character: 0 } }, context: { diagnostics: [] } });
  const extract = actions.find((action) => action.kind === "refactor.extract");
  assert.ok(extract, actions.map((action) => action.title).join(" | "));
  applied.length = 0;
  await connection.sendRequest("workspace/executeCommand", extract.command);
  assert.match(applied[0].changes[uriOf(file)][0].newText, /^static void main_part\(int \*a\)/);
});

test("moves the selected functions to another file", async () => {
  const root = subProject("splitted", {
    "Makefile": "NAME = splitted\nSRC = src/main.c\n",
    "include/splitted.h": "#ifndef SPLITTED_H_\n    #define SPLITTED_H_\n\n#endif\n",
    "src/main.c": "#include \"splitted.h\"\n\nint twice(int x)\n{\n    return x * 2;\n}\n\nint main(void)\n{\n"
      + "    return twice(0);\n}\n",
  });
  const file = path.join(root, "src", "main.c");
  open(file, fs.readFileSync(file, "utf8"));
  const actions = await connection.sendRequest("textDocument/codeAction", { textDocument: { uri: uriOf(file) },
    range: { start: { line: 2, character: 0 }, end: { line: 5, character: 1 } }, context: { diagnostics: [] } });
  const move = actions.find((action) => action.title === "Move twice to src/twice.c (C-O3)");
  assert.ok(move, actions.map((action) => action.title).join(" | "));
  await connection.sendRequest("workspace/executeCommand", move.command);
  assert.match(fs.readFileSync(path.join(root, "src", "twice.c"), "utf8"), /int twice\(int x\)/);
  assert.match(fs.readFileSync(path.join(root, "Makefile"), "utf8"), /src\/twice\.c/);
});

test("Zed's copy of the snippets matches snippets/c.json", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", "..", file), "utf8");
  assert.strictEqual(read("zed/snippets/c.json"), read("snippets/c.json"));
});
