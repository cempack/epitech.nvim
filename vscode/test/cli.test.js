// The command-line tools Zed's tasks run (server/cli.js), driven with piped
// answers as a user would type them.
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const CLI = path.join(__dirname, "..", "server", "cli.js");

const STATE = fs.mkdtempSync(path.join(os.tmpdir(), "epitech-cli-state-"));

function run(cwd, args, input = "") {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd, input, encoding: "utf8",
    env: { ...process.env, XDG_STATE_HOME: STATE } });
  return { code: result.status, out: result.stdout + result.stderr };
}

function tempDir(name) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "epitech-cli-")), name);
  fs.mkdirSync(dir);
  return dir;
}

test("new-project asks the name and libraries, then writes the project", () => {
  const dir = tempDir("my_ls");
  const { code, out } = run(dir, ["new-project", "."], "\n5\n\n");
  assert.strictEqual(code, 0, out);
  assert.match(fs.readFileSync(path.join(dir, "Makefile"), "utf8"), /LDLIBS = .*-lm/);
  assert.ok(fs.existsSync(path.join(dir, "include", "my_ls.h")));
  assert.ok(fs.existsSync(path.join(dir, ".git")));
  assert.match(run(dir, ["new-project", "."]).out, /already has a Makefile/);
});

test("new-file writes the header and adds the file to SRC", () => {
  const dir = tempDir("proj");
  run(dir, ["new-project", "."], "\n\n");
  const { code, out } = run(dir, ["new-file", "src"], "src/parse_args.c\nParse the arguments\n");
  assert.strictEqual(code, 0, out);
  assert.match(fs.readFileSync(path.join(dir, "src", "parse_args.c"), "utf8"), /Parse the arguments/);
  assert.match(fs.readFileSync(path.join(dir, "Makefile"), "utf8"), /src\/parse_args\.c/);
  assert.notStrictEqual(run(dir, ["new-file", "."], "notes.txt\n").code, 0);
});

test("lib adds a function, what it calls, the Makefile lines and prototypes", () => {
  const dir = tempDir("proj");
  run(dir, ["new-project", "."], "\n\n");
  const { code, out } = run(dir, ["lib", ".", "my_strdup"]);
  assert.strictEqual(code, 0, out);
  for (const name of ["my_strdup", "my_strcpy", "my_strlen"]) {
    assert.ok(fs.existsSync(path.join(dir, "lib", "my", `${name}.c`)), name);
  }
  assert.match(fs.readFileSync(path.join(dir, "include", "my.h"), "utf8"), /my_strdup\(/);
  assert.match(fs.readFileSync(path.join(dir, "lib", "my", "Makefile"), "utf8"), /my_strdup\.c/);
  assert.match(run(dir, ["lib", ".", "my_strdup"]).out, /already has/);
  assert.notStrictEqual(run(dir, ["lib", ".", "my_nothing"]).code, 0);
});

test("header adds the header and a guard, once", () => {
  const dir = tempDir("proj");
  fs.writeFileSync(path.join(dir, "tools.h"), "int f(void);\n");
  run(dir, ["header", "tools.h"]);
  const text = fs.readFileSync(path.join(dir, "tools.h"), "utf8");
  assert.match(text, /EPITECH PROJECT/);
  assert.match(text, /#ifndef TOOLS_H_/);
  run(dir, ["header", "tools.h"]);
  assert.strictEqual(fs.readFileSync(path.join(dir, "tools.h"), "utf8"), text);
});

test("bootstrap writes bootstrap/ from inside the project", () => {
  const dir = tempDir("proj");
  run(dir, ["new-project", "."], "\n\n");
  fs.mkdirSync(path.join(dir, "src", "deep"));
  assert.strictEqual(run(path.join(dir, "src", "deep"), ["bootstrap", "."]).code, 0);
  assert.ok(fs.existsSync(path.join(dir, "bootstrap", "Makefile")));
});

test("sync-header writes the prototypes, asking the directories once", () => {
  const dir = tempDir("proj");
  run(dir, ["new-project", "."], "\n\n");
  fs.writeFileSync(path.join(dir, "src", "run.c"), "int run_all(int flags)\n{\n    return flags;\n}\n");
  const first = run(dir, ["sync-header", "."], "src\n");
  assert.strictEqual(first.code, 0, first.out);
  assert.match(first.out, /include\/proj\.h: 1 added/);
  assert.match(fs.readFileSync(path.join(dir, "include", "proj.h"), "utf8"), /int run_all\(int flags\);/);
  assert.match(run(dir, ["sync-header", "."]).out, /0 added · 0 changed · 0 removed/);
});

test("unknown commands print the usage", () => {
  const { code, out } = run(os.tmpdir(), ["nope"]);
  assert.strictEqual(code, 2);
  assert.match(out, /new-project/);
});

test("lib writes a companion header and includes it from my.h", () => {
  const dir = tempDir("proj");
  run(dir, ["new-project", "."], "\n\n");
  const { code, out } = run(dir, ["lib", ".", "my_show_param_array"]);
  assert.strictEqual(code, 0, out);
  assert.match(fs.readFileSync(path.join(dir, "include", "info_param.h"), "utf8"), /struct info_param \{/);
  assert.match(fs.readFileSync(path.join(dir, "include", "my.h"), "utf8"), /#define MY_H_\n\n    #include "info_param.h"\n/);
  assert.match(fs.readFileSync(path.join(dir, "lib", "my", "my_show_param_array.c"), "utf8"),
    /#include "\.\.\/\.\.\/include\/info_param\.h"/);
});
