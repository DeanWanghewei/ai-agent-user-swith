/**
 * Configure the upstream provider in CCR and direct Claude Code to its local port.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const ClaudeGenerator = require('./claude-generator');
const { CONFIG_FILES, DEFAULT_CCR_PORT } = require('../constants');
const { readConfig, saveConfig } = require('../config/storage');

class CCRGenerator extends ClaudeGenerator {
  constructor(projectRoot) {
    super(projectRoot);
    this.ccrConfigDir = path.join(os.homedir(), CONFIG_FILES.CCR_DIR);
    this.ccrConfigFile = path.join(this.ccrConfigDir, CONFIG_FILES.CCR_CONFIG);
  }

  readRouterConfig() {
    return fs.existsSync(this.ccrConfigFile) ? readConfig(this.ccrConfigFile) : {};
  }

  generateCCRConfig(account) {
    if (!account.ccrConfig) return;
    const config = this.readRouterConfig();
    const { providerName, models, defaultModel, backgroundModel, thinkModel } = account.ccrConfig;

    config.Providers ??= [];
    config.Router ??= {};
    if (!Array.isArray(config.Providers) || typeof config.Router !== 'object' || Array.isArray(config.Router)) {
      throw new Error(`Invalid router configuration / 路由配置无效，未覆盖，请检查 ${this.ccrConfigFile}`);
    }

    const provider = config.Providers.find(p => p.name === providerName);
    const updated = {
      api_base_url: account.apiUrl || '',
      api_key: account.apiKey,
      models,
      name: providerName
    };
    if (provider) Object.assign(provider, updated);
    else config.Providers.push(updated);

    config.Router.default = `${providerName},${defaultModel}`;
    config.Router.background = `${providerName},${backgroundModel}`;
    config.Router.think = `${providerName},${thinkModel}`;

    this.ensureDir(this.ccrConfigDir);
    saveConfig(this.ccrConfigFile, config);
    return true;
  }

  getLaunchEnv(account) {
    const port = Number(this.readRouterConfig().PORT ?? DEFAULT_CCR_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`Invalid CCR port / 路由端口无效，请检查 ${this.ccrConfigFile}`);
    }
    return super.getLaunchEnv({
      ...account,
      authMode: 'token',
      apiUrl: `http://127.0.0.1:${port}`
    });
  }

  generateClaudeConfigForCCR(account, options = {}) {
    super.generate(account, options);
    return true;
  }

  generate(account, options = {}) {
    // Validate the local settings before changing the shared router file.
    const claudeConfig = this.buildClaudeConfig(account, options);
    this.generateCCRConfig(account);
    this.saveClaudeConfig(claudeConfig);
  }
}

module.exports = CCRGenerator;
