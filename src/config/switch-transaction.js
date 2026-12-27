// Account selection updates several files synchronously. Keep the originals
// in memory for this operation only, never in a second credential file.
const fs = require('fs');
const path = require('path');
const { saveText } = require('./storage');

const stat = file => fs.lstatSync(file, { throwIfNoEntry: false, bigint: true });

function sameFile(a, b) {
  return a && b && a.dev === b.dev && a.ino === b.ino;
}

function unchanged(a, b) {
  return sameFile(a, b) && a.ctimeNs === b.ctimeNs && a.size === b.size;
}

function saveWithMode(file, bytes, mode) {
  saveText(file, bytes);
  if (process.platform !== 'win32') fs.chmodSync(file, Number(mode) & 0o777);
}

function snapshot(file) {
  const dir = path.dirname(file);
  const parent = stat(dir);
  const before = stat(file);
  if ((parent && !parent.isDirectory()) || (before && (!before.isFile() || before.nlink !== 1n))) {
    throw new Error(`Unsafe configuration path / 未覆盖链接或非普通文件 ${file}`);
  }
  return { file, dir, parent, before, bytes: before && fs.readFileSync(file) };
}

function runSwitch(apply) {
  const changes = [];
  const newDirs = new Map();

  // Limit each step to its own outputs. A generator may fail after writing
  // the first of two files, so inspect what changed even if it threw.
  function write(files, action) {
    const originals = files.map(snapshot);
    try {
      return action();
    } finally {
      for (const item of originals) {
        const after = stat(item.file);
        if (after?.isFile() && !unchanged(item.before, after)) {
          changes.push({ ...item, after });
        }
        if (!item.parent) newDirs.set(item.dir, stat(item.dir));
      }
    }
  }

  let failure;
  try {
    if (apply(write)) return true;
  } catch (error) {
    failure = error;
  }

  const skipped = [];
  for (const { file, before, bytes, after } of changes.reverse()) {
    try {
      // A later edit belongs to its author. Do not silently roll it back.
      if (!unchanged(after, stat(file))) skipped.push(file);
      else if (before) saveWithMode(file, bytes, before.mode);
      else fs.unlinkSync(file);
    } catch {
      skipped.push(file);
    }
  }
  for (const [dir, created] of newDirs) {
    // Only remove empty directories that this switch created.
    try {
      if (created?.isDirectory() && sameFile(created, stat(dir))) fs.rmdirSync(dir);
    } catch { /* keep a directory if another file appeared */ }
  }
  if (skipped.length) {
    throw new Error(`${failure?.message || 'Switch failed'} · 未能回滚，请检查 / Review: ${skipped.join(', ')}`, { cause: failure });
  }
  if (failure) throw failure;
  return false;
}

module.exports = { runSwitch, saveWithMode };
