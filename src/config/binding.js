const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const { agentFor } = require('../agents');
const { createGenerator } = require('../generators');
const { CONFIG_FILES, MODEL_KEYS } = require('../constants');
const { readConfig } = require('./storage');
const { readSettings } = require('./claude-settings');
const { validateAccount } = require('./validate');
const { unchangedKeys } = require('./managed-env');

const AUTH_KEYS = ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL'];

function regularFile(file) {
  return fs.lstatSync(file, { throwIfNoEntry: false })?.isFile();
}

// Status, doctor and the launcher must agree about whether the saved account
// matches the effective project files. Never include values in diagnostics.
function checkBinding(account) {
  validateAccount(account, account.projectRoot);
  // Launcher-only bindings have no generated settings to drift out of sync.
  const agent = agentFor(account.type);
  if (agent) return { agent };
  const generator = createGenerator(account.type, account.projectRoot);
  const stale = () => {
    const error = new Error(`配置缺失或与账号不一致 / Reapply with ais use ${account.id}`);
    error.code = 'AIS_STALE_BINDING';
    throw error;
  };
  if (account.type === 'Codex') {
    const profile = generator.describe(account);
    const pointer = path.join(account.projectRoot, CONFIG_FILES.CODEX_PROFILE);
    if (!regularFile(pointer) || fs.readFileSync(pointer, 'utf8').trim() !== profile.profileName ||
        !regularFile(profile.profilePath) || fs.readFileSync(profile.profilePath, 'utf8') !== profile.content) stale();
    return profile;
  }
  if (account.type === 'Droids') {
    if (!regularFile(generator.droidsConfigFile)) stale();
    const saved = readConfig(generator.droidsConfigFile);
    if (saved.apiKey !== account.apiKey || (saved.baseUrl || '') !== (account.apiUrl || '') ||
        (saved.model || '') !== (account.model || '') ||
        !isDeepStrictEqual(saved.customSettings || {}, account.customEnv || {})) stale();
    return {};
  }
  const overrides = generator.getLaunchEnv(account);
  if (!regularFile(generator.claudeConfigFile)) stale();
  const { env } = readSettings(generator.claudeConfigFile);
  const keys = new Set([...MODEL_KEYS, ...Object.keys(overrides)]);
  if ([...keys].some(key => env[key] !== overrides[key])) stale();
  if (unchangedKeys(env, account.managedEnv).some(key => !Object.hasOwn(overrides, key))) stale();
  if (account.type === 'CCR' && account.ccrConfig) {
    const { Providers, Router } = generator.readRouterConfig();
    const { providerName, models, defaultModel, backgroundModel, thinkModel } = account.ccrConfig;
    const provider = Providers?.find(entry => entry.name === providerName);
    if (provider?.api_key !== account.apiKey || provider.api_base_url !== (account.apiUrl || '') ||
        !isDeepStrictEqual(provider.models, models) || Router?.default !== `${providerName},${defaultModel}` ||
        Router.background !== `${providerName},${backgroundModel}` || Router.think !== `${providerName},${thinkModel}`) stale();
  }
  return { overrides };
}

module.exports = { AUTH_KEYS, checkBinding };
