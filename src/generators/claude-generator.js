/**
 * Account settings shared by Claude Code and Claude Code Router.
 */
const path = require('path');
const BaseGenerator = require('./base-generator');
const { MODEL_KEYS, CONFIG_FILES, GROUP_ENV_KEYS } = require('../constants');
const { saveConfig } = require('../config/storage');
const { readSettings } = require('../config/claude-settings');
const { managedEnv, unchangedKeys } = require('../config/managed-env');

class ClaudeGenerator extends BaseGenerator {
  constructor(projectRoot) {
    super(projectRoot);
    this.claudeDir = path.join(this.projectRoot, CONFIG_FILES.CLAUDE_DIR);
    this.claudeConfigFile = path.join(this.claudeDir, CONFIG_FILES.CLAUDE_LOCAL_CONFIG);
  }

  // Never promote arbitrary variables from a project's settings file to a
  // child process. Only the selected account supplies launch overrides.
  getLaunchEnv(account) {
    if (typeof account.apiKey !== 'string' || !account.apiKey.trim()) {
      throw new Error('Missing Claude credential / Claude 账号缺少密钥');
    }
    // Claude merges env from user and shared settings even after the shell
    // variable is removed. Explicitly shadow both the old URL and other key.
    const env = {
      ...account.customEnv,
      ANTHROPIC_BASE_URL: account.apiUrl || 'https://api.anthropic.com',
      ANTHROPIC_API_KEY: account.authMode === 'apiKey' ? account.apiKey : '',
      ANTHROPIC_AUTH_TOKEN: account.authMode === 'apiKey' ? '' : account.apiKey
    };

    const group = account.modelGroups && account.activeModelGroup
      ? account.modelGroups[account.activeModelGroup]
      : account.modelConfig; // Pre-model-group accounts
    if (group) {
      for (const name of MODEL_KEYS) {
        const model = group[name] || group.DEFAULT_MODEL;
        if (model) env[name] = model;
      }
      for (const name of GROUP_ENV_KEYS) {
        if (group[name] !== undefined) env[name] = group[name];
      }
    }
    return env;
  }

  buildClaudeConfig(account, { previousAccount, mcpServers } = {}) {
    const config = readSettings(this.claudeConfigFile);
    const env = config.env;
    for (const key of MODEL_KEYS) delete env[key];
    // Keep manual edits and group-scoped settings absent from the new group.
    const snapshot = previousAccount?.managedEnv ?? managedEnv(previousAccount?.customEnv);
    for (const key of unchangedKeys(env, snapshot)) delete env[key];
    config.env = { ...env, ...this.getLaunchEnv(account) };
    config.permissions ??= { allow: [], deny: [], ask: [] };
    if (mcpServers) config.mcpServers = mcpServers;
    return config;
  }

  // Changing a model group must not silently apply pending credential,
  // endpoint or custom variable edits made in a different window.
  generateModels(account) {
    const config = readSettings(this.claudeConfigFile);
    const overrides = this.getLaunchEnv(account);
    for (const key of MODEL_KEYS) delete config.env[key];
    for (const key of [...MODEL_KEYS, ...GROUP_ENV_KEYS]) {
      if (Object.hasOwn(overrides, key)) config.env[key] = overrides[key];
    }
    this.saveClaudeConfig(config);
  }

  saveClaudeConfig(config) {
    this.ensureDir(this.claudeDir);
    saveConfig(this.claudeConfigFile, config);
  }

  generate(account, options = {}) {
    this.saveClaudeConfig(this.buildClaudeConfig(account, options));
  }
}

module.exports = ClaudeGenerator;
