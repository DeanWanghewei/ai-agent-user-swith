// Codex rejects the entire user config if even an unused provider still uses
// "chat". Only repair legacy tables explicitly referenced by an AIS profile.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');
const { CONFIG_FILES } = require('../constants');
const { saveText } = require('./storage');

// TOML strings can contain complete examples of old profiles. Hide every line
// inside a multiline string, including its delimiters, before matching tables.
// Do not attempt any edit if we lose track of a string boundary.
function singleLines(lines) {
  let quote = '';
  let depth = 0;
  const visible = [];
  for (const line of lines) {
    let hidden = !!quote || depth > 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (!quote) {
        if (ch === '#') break;
        if (ch === '[' || ch === '{') depth++;
        if (ch === ']' || ch === '}') depth--;
        if (depth < 0) return null;
        if (ch !== '"' && ch !== "'") continue;
        quote = line.startsWith(ch.repeat(3), i) ? ch.repeat(3) : ch;
        if (quote.length === 3) hidden = true;
        i += quote.length - 1;
      } else if (quote[0] === '"' && ch === '\\') {
        i++;
      } else if (line.startsWith(quote, i)) {
        if (quote.length === 3) {
          // A multiline string can end in 3, 4 or 5 consecutive quotes.
          let n = 3;
          while (line[i + n] === ch) n++;
          if (n > 5) return null;
          i += n - 1;
        }
        quote = '';
      }
    }
    if (quote.length === 1) return null;
    visible.push(hidden || depth > 0 ? '' : line.trim());
  }
  return quote || depth ? null : visible;
}

const CHAT = /^wire_api\s*=\s*(["'])chat\1\s*(?:#.*)?$/;
const MARKER = /^# AIS Profile for project:\s*\S/;
const PROFILE = /^\[profiles\.ais_[a-zA-Z0-9_-]+\]\s*(?:#.*)?$/;
const PROVIDER = /^\[model_providers\.(ais_[a-zA-Z0-9_-]+)\]\s*(?:#.*)?$/;
const LINK = /^model_provider\s*=\s*(["'])(ais_[a-zA-Z0-9_-]+)\1\s*(?:#.*)?$/;

function findLegacy(lines) {
  const referenced = new Set();
  const candidates = [];
  let profile = false;
  let provider;
  for (const [index, line] of lines.entries()) {
    if (line.startsWith('[')) {
      profile = PROFILE.test(line) && MARKER.test(lines[index - 1]);
      provider = PROVIDER.exec(line)?.[1];
    } else if (CHAT.test(line)) {
      candidates.push({ index, provider });
    } else if (profile) {
      const link = LINK.exec(line);
      if (link) referenced.add(link[2]);
    }
  }
  const edits = candidates.filter(({ provider }) => referenced.has(provider));
  return { edits, manualCount: candidates.length - edits.length };
}

function inspectLegacyCodex({ fix = false } = {}) {
  const home = process.env.CODEX_HOME || path.join(os.homedir(), CONFIG_FILES.CODEX_DIR);
  const file = path.resolve(home, CONFIG_FILES.CODEX_CONFIG);
  const result = { path: file, count: 0 };
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return result;
  if (!stat.isFile()) return { ...result, manualCount: 1 };

  const original = fs.readFileSync(file);
  const text = original.toString('utf8');
  const lines = text.split('\n');
  if (!lines.some(line => CHAT.test(line.trim()))) return result;
  const visible = singleLines(lines);
  if (!visible || !Buffer.from(text).equals(original)) return { ...result, manualCount: 1 };

  const { edits, manualCount } = findLegacy(visible);
  if (manualCount) result.manualCount = manualCount;
  result.count = edits.length;
  if (stat.nlink !== 1) return { ...result, count: 0, manualCount: manualCount + edits.length };
  if (fix !== true || !edits.length) return result;

  // Replace only the value, retaining quotes, comments and original line endings.
  for (const { index } of edits) lines[index] = lines[index].replace('chat', 'responses');
  const backupPath = `${file}.ais-${randomUUID()}.bak`;
  fs.writeFileSync(backupPath, original, { flag: 'wx', mode: 0o600 });
  if (!fs.lstatSync(file).isFile() || !original.equals(fs.readFileSync(file))) {
    throw new Error(`Codex config changed / 文件已更改，未覆盖，请手动检查 ${file}`);
  }
  saveText(file, lines.join('\n'));
  return { ...result, backupPath };
}

module.exports = { inspectLegacyCodex };
