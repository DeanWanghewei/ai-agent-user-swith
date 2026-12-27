const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

function readConfig(file) {
  const text = fs.readFileSync(file, 'utf8');
  try {
    const config = JSON.parse(text);
    if (config && typeof config === 'object' && !Array.isArray(config)) return config;
  } catch {
    // A JSON.parse error can include the contents of credentials.
  }
  throw new Error(`Invalid configuration / 配置文件损坏，未覆盖，请检查 ${file}`);
}

// Replace the file only after the complete JSON is on disk.
function saveText(file, text) {
  const tmp = path.join(path.dirname(file), `.ais-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmp, text, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function saveConfig(file, config) {
  saveText(file, JSON.stringify(config, null, 2));
}

module.exports = { readConfig, saveConfig, saveText };
