// Claude Code settings and MCP state have distinct user files. Environment
// edits must never land in ~/.claude.json (session and project state).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { isDeepStrictEqual } = require('util');
const { CONFIG_FILES } = require('../constants');
const { readConfig, saveConfig } = require('./storage');

const validKey = key => typeof key === 'string' && /^[A-Z_][A-Z0-9_]*$/.test(key);
const validValue = value => typeof value === 'string' && !!value.trim() && !value.includes('\0');

function getClaudeUserConfigPath() {
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), CONFIG_FILES.CLAUDE_DIR);
  return path.resolve(dir, CONFIG_FILES.CLAUDE_USER_CONFIG);
}

function projectSettings(root) {
  return path.join(root, CONFIG_FILES.CLAUDE_DIR, CONFIG_FILES.CLAUDE_LOCAL_CONFIG);
}

function readSettings(file) {
  // Reject links on reads too: the UI must not expose another file's env.
  const parent = fs.lstatSync(path.dirname(file), { throwIfNoEntry: false });
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if ((parent && !parent.isDirectory()) || (stat && (!stat.isFile() || stat.nlink !== 1))) {
    throw new Error(`Unsafe configuration path / 请检查配置文件或目录链接 ${file}`);
  }
  const config = stat ? readConfig(file) : {};
  if (config.env === undefined) config.env = {};
  if (!config.env || typeof config.env !== 'object' || Array.isArray(config.env)) {
    throw new Error(`Invalid env / 环境变量配置无效，未覆盖，请检查 ${file}`);
  }
  return config;
}

function writeEnv(file, config, original) {
  if (!config?.env || typeof config.env !== 'object' || Array.isArray(config.env)) {
    throw new Error('Invalid env / 环境变量配置无效');
  }
  const current = readSettings(file);
  if (original && !isDeepStrictEqual(current.env, original)) {
    throw new Error(`配置已变化，请重新编辑 / Settings changed. Please retry: ${file}`);
  }
  if (isDeepStrictEqual(current.env, config.env)) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  saveConfig(file, { ...current, env: config.env });
  return true;
}

// Web and CLI edits must resolve exactly the same target. Only callers can
// supply a default scope, so destructive operations can require an explicit one.
function envScope(config, level) {
  if (level !== 'project' && level !== 'user') {
    throw new Error('Invalid --level / 请选择 --level project 或 --level user');
  }
  const root = level === 'project' && config.findProjectRoot();
  if (level === 'project' && !root) throw new Error('项目未配置 / Run ais use first or specify --level user.');
  const file = root ? projectSettings(root) : getClaudeUserConfigPath();
  const original = readSettings(file).env;
  const env = { ...original };
  return { env, file, level, save: () => writeEnv(file, { env }, original) };
}

module.exports = {
  envScope, validKey, validValue,
  readSettings,
  getClaudeUserConfigPath,
  readClaudeProjectConfig: root => readSettings(projectSettings(root)),
  writeClaudeProjectConfig: (config, root) => writeEnv(projectSettings(root), config),
  readClaudeUserConfig: () => readSettings(getClaudeUserConfigPath()),
  writeClaudeUserConfig: config => writeEnv(getClaudeUserConfigPath(), config)
};
