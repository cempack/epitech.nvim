// Limits and failure paths of the extension's I/O: the whole-project check's
// ignore list and Makefile switch, the formatter's output buffer, the
// banana runner's settings and timeout, and the update download's cleanup.
"use strict";

const { tempDir } = require("./tmp");

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const parser = require("../src/parser");

function repo(files) {
  const dir = tempDir("epitech-robust-");
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  spawnSync("git", ["init", "-q"], { cwd: dir });
  spawnSync("git", ["add", "-A"], { cwd: dir });
  return dir;
}

test("the project check skips ignored files and the Makefile when told to", async () => {
  await parser.init();
  const check = require("../src/check");
  const dir = repo({
    "src/Bad-Name.c": "int main(void)\n{\n    return 0;\n}\n",
    "src/good_name.c": "int main(void)\n{\n    return 0;\n}\n",
    "Makefile": "all:\n\techo hi   \n",
  });
  const base = { cmd: "epiclang-that-does-not-exist", hints: false };
  const named = (result, name) => result.entries.filter((entry) => entry.file.endsWith(name));

  const all = await check.run(dir, base);
  assert.ok(named(all, "Bad-Name.c").length > 0, "fixture should be flagged without an ignore list");
  assert.ok(named(all, "Makefile").length > 0, "fixture Makefile should be flagged by default");

  const ignored = (file) => file.endsWith("Bad-Name.c");
  const filtered = await check.run(dir, { ...base, ignored, makefile: false });
  assert.strictEqual(named(filtered, "Bad-Name.c").length, 0);
  assert.strictEqual(named(filtered, "Makefile").length, 0);
  assert.ok(named(filtered, "good_name.c").length === 0);
  fs.rmSync(dir, { recursive: true });
});

test("the formatter takes output larger than 1 MiB", () => {
  const { formatText } = require("../src/format");
  const dir = tempDir("epitech-fmt-");
  // A stand-in clang-format that prints its input back.
  const fake = path.join(dir, "fake-clang-format");
  fs.writeFileSync(fake, "#!/bin/sh\ncat\n", { mode: 0o755 });
  const text = "int a;\n".repeat(200000);
  const out = formatText(text, { styleFile: "/dev/null", clangFormat: fake });
  assert.ok(out.length > 1024 * 1024);
  fs.rmSync(dir, { recursive: true });
});

test("banana falls back to its default args when the setting is not an array", async () => {
  const banana = require("../src/banana");
  const dir = tempDir("epitech-banana-");
  const file = path.join(dir, "a.c");
  fs.writeFileSync(file, "int a;\n");
  for (const args of ["-x c", 42, undefined, null]) {
    await assert.rejects(banana.run(file, { root: dir, args, cmd: "epiclang-that-does-not-exist" }).promise,
      { code: "ENOENT" });
  }
  fs.rmSync(dir, { recursive: true });
});

test("banana resolves with the partial output when the checker runs too long", async () => {
  const banana = require("../src/banana");
  const dir = tempDir("epitech-slow-");
  const file = path.join(dir, "a.c");
  fs.writeFileSync(file, "int a;\n");
  const started = Date.now();
  const job = banana.run(file, { root: dir, cmd: process.execPath, args: ["-e",
    "process.stderr.write('noise\\n'); setTimeout(() => {}, 60000)"], timeout: 300 });
  const entries = await job.promise;
  assert.ok(Array.isArray(entries));
  assert.ok(Date.now() - started < 20000, "the run should be killed, not waited for");
  fs.rmSync(dir, { recursive: true });
});

test("the update download removes its temporary directory when the body fails", async () => {
  const update = require("../src/update");
  const scratch = tempDir("epitech-tmp-");
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = scratch;
  const seen = [];
  update.setFetch(async (url, options) => {
    seen.push(options);
    return { ok: true, arrayBuffer: async () => { throw new Error("connection reset"); } };
  });
  try {
    await assert.rejects(update.download("https://example.invalid/epitech.vsix"), /connection reset/);
    assert.deepStrictEqual(fs.readdirSync(scratch), []);
    assert.ok(seen[0].signal, "the download carries a timeout signal");
  } finally {
    process.env.TMPDIR = previous;
    update.setFetch((...args) => fetch(...args));
  }
  fs.rmSync(scratch, { recursive: true });
});

test("the release lookup carries a timeout signal", async () => {
  const update = require("../src/update");
  let signal;
  update.setFetch(async (url, options) => {
    signal = options.signal;
    return { ok: true, json: async () => [] };
  });
  try {
    assert.strictEqual(await update.latest(), undefined);
  } finally {
    update.setFetch((...args) => fetch(...args));
  }
  assert.ok(signal, "latest() passes an AbortSignal");
});
