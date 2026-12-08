#!/usr/bin/env node
// The Epitech tools from a terminal, for editors without commands of their
// own: Zed runs these as tasks ("epitech: new project"… in its task picker,
// alt-shift-t). Same code as the language server and the VS Code extension.
//
//   cli.js new-project [dir]   a project that passes Banana (asks its libraries)
//   cli.js bootstrap [path]    the subject's bootstrap/ for the project at path
//   cli.js new-file [dir]      asks for a name and a description
//   cli.js header <file>       the Epitech header (and a guard for a .h)
//   cli.js lib [path] [name…]  the Pool's libmy functions, into lib/my
//   cli.js check [path]        Banana and the rules on the whole project
//   cli.js make [path] [target…]  make at the project's root (bootstrap/ included)
//   cli.js sync-header [path]  the project header's prototypes from the .c files
"use strict";

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { spawnSync } = require("child_process");

const src = (name) => require(path.join(__dirname, "..", "src", name));
const data = src("data");
const header = src("header");
const lib = src("lib");
const parser = src("parser");
const project = src("project");
const scaffold = src("scaffold");
const projectState = src("state");
const util = src("util");

const tty = process.stdout.isTTY;
const paint = (code) => (text) => (tty ? `\x1b[${code}m${text}\x1b[0m` : text);
const bold = paint("1");
const dim = paint("2");
const green = paint("32");
const yellow = paint("33");
const red = paint("31");
const accent = paint("34");

function say(mark, text) {
  console.log(`${mark} ${text}`);
}

const ok = (text) => say(green("✓"), text);
const warn = (text) => say(yellow("!"), text);
const fail = (text) => {
  say(red("✗"), text);
  process.exitCode = 1;
};

function title(text) {
  console.log(`\n${bold(accent("epitech"))} ${bold(text)}\n`);
}

// One reader for every question, so answers typed ahead (or piped) wait in
// order instead of being lost when a prompt closes.
let reader;
const pending = [];
const waiting = [];

function ask(question, initial = "") {
  if (!reader) {
    reader = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
    reader.on("line", (line) => (waiting.length ? waiting.shift()(line.trim()) : pending.push(line.trim())));
    reader.on("close", () => waiting.splice(0).forEach((resolve) => resolve("")));
  }
  process.stdout.write(question);
  if (initial && tty) {
    reader.write(initial);
  }
  if (pending.length) {
    const line = pending.shift();
    if (!tty) {
      process.stdout.write(line + "\n");
    }
    return Promise.resolve(line);
  }
  return new Promise((resolve) => waiting.push((line) => {
    if (!tty) {
      process.stdout.write(line + "\n");
    }
    resolve(line);
  }));
}

function dirOf(target) {
  const full = path.resolve(target || process.cwd());
  return fs.existsSync(full) && fs.statSync(full).isFile() ? path.dirname(full) : full;
}

// Opens a file in Zed when the command runs from one.
function open(file) {
  if (process.env.ZED_TERM || process.env.ZED_WORKTREE_ROOT) {
    spawnSync("zed", [file], { stdio: "ignore" });
  }
}

// Toggles items from a numbered list until Enter on an empty line.
async function pick(question, items) {
  const chosen = new Set();
  for (;;) {
    console.log(question);
    items.forEach((item, i) => console.log(`  ${chosen.has(i) ? green("[x]") : dim("[ ]")} ${bold(String(i + 1))} ${item}`));
    const answer = await ask(dim("Numbers to toggle, Enter when done: "));
    if (!answer) {
      return [...chosen].sort();
    }
    for (const word of answer.split(/[\s,]+/)) {
      const i = Number(word) - 1;
      if (Number.isInteger(i) && i >= 0 && i < items.length) {
        chosen.has(i) ? chosen.delete(i) : chosen.add(i);
      }
    }
    if (tty) {
      process.stdout.write(`\x1b[${items.length + 2}A\x1b[J`);
    }
  }
}

// One item from a numbered list; undefined on an empty answer.
async function choose(question, items) {
  console.log(question);
  items.forEach((item, i) => console.log(`  ${bold(String(i + 1))} ${item}`));
  const answer = await ask(dim("Number: "));
  const i = Number(answer) - 1;
  return Number.isInteger(i) && i >= 0 && i < items.length ? i : undefined;
}

async function syncHeader(args) {
  const sync = src("header_sync");
  const root = project.root(dirOf(args[0]));
  title(`sync the header of ${path.basename(root)}`);
  let headerFile = util.knownProjectHeader(root, projectState.get(root));
  if (!headerFile) {
    const choices = util.headerChoices(root);
    const i = await choose("Which header gets the prototypes?", choices);
    if (i === undefined) {
      return;
    }
    projectState.update(root, { header: choices[i] });
    headerFile = path.join(root, choices[i]);
  }
  let dirs = projectState.get(root).header_dirs;
  if (!dirs) {
    const answer = await ask(`Directories whose functions go in the header ${dim("(space-separated)")}: `,
      sync.defaultDirs(root).join(" "));
    dirs = (answer || sync.defaultDirs(root).join(" ")).split(/[\s,]+/).filter(Boolean);
  }
  const result = sync.run(root, { headerFile, dirs, formatOptions: { styleFile: data.styleFile } });
  if (result.error) {
    fail(result.error);
    return;
  }
  ok(result.summary);
  open(result.file);
}

async function newProject(args) {
  const dir = dirOf(args[0]);
  title(`new project in ${path.basename(dir)}/`);
  if (fs.existsSync(path.join(dir, "Makefile"))) {
    warn(`${path.basename(dir)} already has a Makefile: nothing written.`);
    return;
  }
  const name = (await ask(`Project name ${dim("(Enter: " + path.basename(dir) + ")")}: `)) || path.basename(dir);
  if (!/^[A-Za-z0-9_.-]+$/.test(name)) {
    fail("A project name is letters, digits, _, - and . only.");
    return;
  }
  const chosen = await pick("\nLibraries to link:", scaffold.LIBRARIES.map((l) => l.name));
  const ldlibs = scaffold.libraryFlags(chosen);
  const written = scaffold.create(dir, name, ldlibs, scaffold.DEFAULTS, { styleFile: data.styleFile });
  if (!written) {
    warn(`${path.basename(dir)} already has a Makefile: nothing written.`);
    return;
  }
  if (!fs.existsSync(path.join(dir, ".git"))) {
    spawnSync("git", ["init", "-q"], { cwd: dir });
  }
  console.log("");
  written.forEach((file) => ok(file));
  console.log(dim(`\nmake builds ${name}, make tests_run runs the tests, make debug builds for gdb.`));
  open(path.join(dir, "src", "main.c"));
}

async function addLib(args) {
  const root = project.root(dirOf(args[0] && !/^my_/.test(args[0]) ? args[0] : undefined));
  let wanted = args.filter((a) => /^my_/.test(a));
  title(`libmy for ${path.basename(root)}`);
  const unknown = wanted.filter((name) => !Object.hasOwn(scaffold.catalog(), name));
  if (unknown.length > 0) {
    fail(`Not in libmy: ${unknown.join(", ")}`);
    return;
  }
  if (wanted.length === 0) {
    const missing = lib.missing(root, lib.names());
    if (missing.length === 0) {
      ok("lib/my already has every libmy function.");
      return;
    }
    const chosen = await pick("Functions to add (what they call comes along):",
      missing.map((name) => scaffold.catalog()[name].prototype));
    wanted = chosen.map((i) => missing[i]);
    if (wanted.length === 0) {
      return;
    }
  }
  const { added, linked } = lib.add(root, wanted, { styleFile: data.styleFile });
  console.log("");
  if (added.length === 0) {
    ok(`lib/my already has ${wanted.join(", ")}.`);
    return;
  }
  added.forEach((name) => ok(`lib/my/${name}.c`));
  ok(`prototypes in ${lib.headerPath(root)}, sources in lib/my/Makefile`);
  if (!linked) {
    warn("Your Makefile doesn't build lib/my yet: add $(MAKE) -C lib/my before linking, and -L./lib/my -lmy.");
  }
}

function bootstrap(args) {
  const dir = scaffold.bootstrapParent(project.root(dirOf(args[0])));
  title(`bootstrap for ${path.basename(dir)}`);
  const written = scaffold.createBootstrap(dir, scaffold.DEFAULTS);
  if (written === undefined) {
    ok("bootstrap/ is already set up.");
  } else {
    written.forEach((file) => ok(file));
  }
  open(path.join(dir, scaffold.BOOTSTRAP, "src", "main.c"));
}

async function newFile(args) {
  const base = dirOf(args[0]);
  const root = project.root(base);
  title(`new file in ${path.basename(root)}`);
  const answer = await ask(`File ${dim("(.c or .h, from the project)")}: `, "src/");
  if (!/\.[ch]$/.test(answer)) {
    fail("Give the file a .c or .h name.");
    return;
  }
  const file = path.isAbsolute(answer) ? answer : path.join(root, answer);
  if (fs.existsSync(file)) {
    warn(`${answer} already exists.`);
    open(file);
    return;
  }
  const description = await ask("Description: ");
  if (!description) {
    fail("A description goes in the header.");
    return;
  }
  const fileRoot = project.root(file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, scaffold.newFile(file, project.name(fileRoot), description).join("\n") + "\n");
  ok(`${path.relative(fileRoot, file)} with its header`);
  const makefilePath = path.join(fileRoot, "Makefile");
  if (file.endsWith(".c") && fs.existsSync(makefilePath)) {
    const lines = fs.readFileSync(makefilePath, "utf8").replace(/\n$/, "").split("\n");
    const rel = path.relative(fileRoot, file);
    const result = scaffold.addSource(lines, rel, scaffold.sourceVariable(rel, lines));
    if (result.error) {
      warn(result.error);
    } else if (result.lines !== lines) {
      fs.writeFileSync(makefilePath, result.lines.join("\n") + "\n");
      ok(`added to the Makefile's ${scaffold.sourceVariable(rel, lines)}`);
    }
  }
  open(file);
}

function addHeader(args) {
  const file = args[0] && path.resolve(args[0]);
  if (!file || !fs.existsSync(file)) {
    fail("Run it on a file (the task does that for the current one).");
    return;
  }
  title(`header for ${path.basename(file)}`);
  let lines = fs.readFileSync(file, "utf8").replace(/\n$/, "").split("\n");
  const makefile = /(^|\/)Makefile$/.test(file);
  let changed = false;
  if (header.existingHeader(lines.slice(0, 8))) {
    ok("It already has the Epitech header.");
  } else {
    const root = project.root(file);
    const inserted = header.newHeader(lines, makefile ? header.styles.make : header.styles.c, project.name(root),
      path.basename(file, path.extname(file)).replace(/_/g, " "), String(new Date().getFullYear()));
    lines = lines.slice(0, inserted.at).concat(inserted.lines, lines.slice(inserted.at));
    changed = true;
    ok("Epitech header added.");
  }
  if (file.endsWith(".h")) {
    const guarded = header.guard(lines, path.basename(file));
    if (guarded.result === "present") {
      ok("It already has an include guard.");
    } else {
      lines = guarded.lines;
      changed = true;
      ok(guarded.result === "added" ? "Include guard added." : "#pragma once replaced with a guard.");
    }
  }
  if (changed) {
    fs.writeFileSync(file, lines.join("\n") + "\n");
  }
}

async function runCheck(args) {
  const check = src("check");
  const root = project.root(dirOf(args[0]));
  title(`check ${path.basename(root)}`);
  if (!project.files(root, [])) {
    fail(`${path.basename(root)} isn't a git repository: the check covers the files git tracks.`);
    return;
  }
  const result = await check.run(root, {
    cmd: "epiclang", args: ["-x", "c", "-fsyntax-only"], hints: true,
    progress: (done, total) => tty && process.stdout.write(`\r${dim(`checking ${done}/${total} files…`)}  `),
  });
  if (tty) {
    process.stdout.write("\r\x1b[K");
  }
  const levels = { fatal: red("FATAL"), major: red("major"), minor: yellow("minor"), info: accent("info "),
    hint: dim("hint ") };
  let last = "";
  for (const e of result.entries) {
    const rel = path.relative(root, e.file);
    if (rel !== last) {
      console.log(`\n${bold(rel)}`);
      last = rel;
    }
    console.log(`  ${dim(String(e.line + 1).padStart(4))}  ${levels[e.level] || e.level}  ${e.code}  ${e.message}`);
  }
  const c = result.counts;
  console.log("");
  if (result.bananaMissing) {
    warn("epiclang isn't installed: only the repository rules, Makefiles and hints were checked.");
  }
  if (c.fatal + c.major > 0) {
    fail(`${c.fatal} fatal · ${c.major} major · ${c.minor} minor · ${c.info} info · ${c.hint} hints`);
  } else if (result.entries.length > 0) {
    ok(`no fatal or major. ${c.minor} minor · ${c.info} info · ${c.hint} hints`);
  } else {
    ok("Clean: nothing to report.");
  }
}

function runMake(args) {
  const [first, ...rest] = args;
  const isPath = first && (first.includes("/") || first === "." || fs.existsSync(first));
  const root = project.root(dirOf(isPath ? first : undefined));
  const targets = isPath ? rest : args;
  title(`make ${targets.join(" ")}`.trim() + dim(`  in ${path.basename(root)}/`));
  const result = spawnSync("make", targets, { cwd: root, stdio: "inherit" });
  console.log("");
  if (result.error) {
    fail(`make didn't run: ${result.error.message}`);
  } else if (result.status === 0) {
    ok("Done.");
  } else {
    fail(`make stopped (exit ${result.status}).`);
  }
}

const USAGE = `epitech tools
  new-project [dir]    a project that passes Banana
  bootstrap [path]     the subject's bootstrap/
  new-file [dir]       a .c/.h with its header, added to the Makefile
  header <file>        the Epitech header (and a guard for a .h)
  lib [path] [my_…]    libmy functions into lib/my
  check [path]         check the whole project
  make [path] [target] make at the project's root
  sync-header [path]   the header's prototypes from the .c files`;

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const commands = { "new-project": newProject, bootstrap, "new-file": newFile, header: addHeader, lib: addLib,
    check: runCheck, make: runMake, "sync-header": syncHeader };
  if (!commands[command]) {
    console.log(USAGE);
    process.exitCode = command ? 2 : 0;
    return;
  }
  try {
    await parser.init();
    await commands[command](args);
  } catch (error) {
    fail(error.message);
  } finally {
    if (reader) {
      reader.close();
    }
  }
}

main();
