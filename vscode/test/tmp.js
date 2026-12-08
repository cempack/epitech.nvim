// Temporary directories for the tests, removed when the test file's process
// exits (node --test runs each file in its own process), so a run leaves
// nothing behind in the system's temp directory.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const created = [];

process.on("exit", () => {
  for (const dir of created) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// A new directory under the temp directory, its real path (macOS's /tmp is
// a link).
function tempDir(prefix) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  created.push(dir);
  return dir;
}

module.exports = { tempDir };
