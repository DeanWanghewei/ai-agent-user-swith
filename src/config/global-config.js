/**
 * Global Configuration Manager
 * Handles global configuration operations (accounts, MCP servers in home directory)
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { CONFIG_FILES } = require('../constants');
const { readConfig, saveConfig } = require('./storage');

class GlobalConfigManager {
  constructor() {
    this.globalConfigDir = path.join(os.homedir(), CONFIG_FILES.GLOBAL_DIR);
    this.globalConfigFile = path.join(this.globalConfigDir, CONFIG_FILES.GLOBAL_CONFIG);
    this.projectConfigFilename = '.ais-project-config';
    this.ensureConfigExists();
  }

  /**
   * Ensure configuration directories and files exist
   */
  ensureConfigExists() {
    if (!fs.existsSync(this.globalConfigDir)) {
      fs.mkdirSync(this.globalConfigDir, { recursive: true, mode: 0o700 });
    }

    if (!fs.existsSync(this.globalConfigFile)) {
      this.save({ accounts: {}, mcpServers: {}, nextAccountId: 1 });
    }

    this.migrateAccountIds();
  }

  /**
   * Find project root by searching upwards for .ais-project-config file
   */
  findProjectRoot(startDir = process.cwd()) {
    const dir = this.projectRoot(startDir);
    return fs.existsSync(path.join(dir, this.projectConfigFilename)) ? dir : null;
  }

  // On first use from a subdirectory, initialize at the nearest Git root.
  projectRoot(startDir = process.cwd()) {
    let dir = path.resolve(startDir);
    while (true) {
      if (fs.existsSync(path.join(dir, this.projectConfigFilename)) ||
          fs.existsSync(path.join(dir, '.git'))) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) return path.resolve(startDir);
      dir = parent;
    }
  }

  read() {
    const config = readConfig(this.globalConfigFile);
    config.accounts ??= {};
    if (typeof config.accounts !== 'object' || Array.isArray(config.accounts) ||
        Object.values(config.accounts).some(a => !a || typeof a !== 'object' || Array.isArray(a))) {
      throw new Error(`Invalid accounts / 账号列表损坏，未覆盖 ${this.globalConfigFile}`);
    }
    if (!config.nextAccountId) config.nextAccountId = 1;
    return config;
  }

  /**
   * Save global configuration
   */
  save(config) {
    saveConfig(this.globalConfigFile, config);
  }

  /**
   * Migrate existing accounts to have IDs
   */
  migrateAccountIds() {
    const config = this.read();
    let needsSave = false;

    const accounts = Object.values(config.accounts);
    const seen = new Set();
    const pending = [];
    let maxId = 0;
    for (const account of accounts) {
      const id = typeof account.id === 'string' && /^\d+$/.test(account.id) ? Number(account.id) : account.id;
      if (!Number.isSafeInteger(id) || id < 1 || seen.has(id)) {
        pending.push(account);
        continue;
      }
      seen.add(id);
      maxId = Math.max(id, maxId);
      if (id !== account.id) {
        account.id = id;
        needsSave = true;
      }
    }
    if (typeof config.nextAccountId === 'string' && /^\d+$/.test(config.nextAccountId)) {
      config.nextAccountId = Number(config.nextAccountId);
      needsSave = true;
    }
    if (!Number.isSafeInteger(config.nextAccountId) || config.nextAccountId <= maxId) {
      config.nextAccountId = maxId + 1;
      needsSave = true;
    }
    if (!Number.isSafeInteger(config.nextAccountId + pending.length)) {
      throw new Error(`Invalid account ID range / 账号 ID 超出范围，请检查 ${this.globalConfigFile}`);
    }
    for (const account of pending) {
      account.id = config.nextAccountId++;
      needsSave = true;
    }

    if (needsSave) {
      this.save(config);
    }
  }

  /**
   * Get account by ID or name
   */
  getAccountByIdOrName(idOrName) {
    const accounts = this.getAllAccounts();

    if (/^[0-9]+$/.test(idOrName)) {
      for (const [name, account] of Object.entries(accounts)) {
        if (account.id === Number(idOrName)) return { ...account, name };
      }
    }
    if (Object.hasOwn(accounts, idOrName)) {
      return { ...accounts[idOrName], name: String(idOrName) };
    }
    return null;
  }

  /**
   * Add or update an account
   */
  addAccount(name, accountData) {
    const config = this.read();

    this.putAccount(config, name, accountData);
    this.save(config);
    return true;
  }

  importAccounts(accounts, overwrite = false) {
    const config = this.read();
    const { validateAccount } = require('./validate');
    const root = this.projectRoot();
    let imported = 0;
    let skipped = 0;
    if (!accounts || typeof accounts !== 'object' || Array.isArray(accounts)) {
      throw new Error('Invalid export / 请选择 AIS 导出的账号 JSON');
    }
    for (const [name, data] of Object.entries(accounts)) {
      if (Object.hasOwn(config.accounts, name) && !overwrite) {
        skipped++;
        continue;
      }
      validateAccount({ ...data, name }, root);
      this.putAccount(config, name, data);
      imported++;
    }
    // Validate the whole batch before replacing the file, preserving local IDs.
    if (imported) this.save(config);
    return { imported, skipped };
  }

  putAccount(config, name, accountData) {
    if (typeof name !== 'string' || !name.trim() || /[\x00-\x1f\x7f]/.test(name) ||
        ['__proto__', 'constructor', 'prototype', '.', '..'].includes(name)) {
      throw new Error('Invalid account name / 账号名无效');
    }
    const isNewAccount = !Object.hasOwn(config.accounts, name);
    const accountId = isNewAccount ? config.nextAccountId : config.accounts[name].id;

    config.accounts[name] = {
      ...accountData,
      id: accountId,
      createdAt: config.accounts[name]?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    delete config.accounts[name].name;

    if (isNewAccount) config.nextAccountId++;
  }

  /**
   * Get all accounts
   */
  getAllAccounts() {
    const config = this.read();
    return config.accounts || {};
  }

  /**
   * Get a specific account
   */
  getAccount(name) {
    const accounts = this.getAllAccounts();
    return Object.hasOwn(accounts, name) ? accounts[name] : null;
  }

  /**
   * Remove an account
   */
  removeAccount(name) {
    const config = this.read();
    if (Object.hasOwn(config.accounts, name)) {
      delete config.accounts[name];
      this.save(config);
      return true;
    }
    return false;
  }

  /**
   * Check if an account exists
   */
  accountExists(name) {
    const accounts = this.getAllAccounts();
    return Object.hasOwn(accounts, name);
  }

  // MCP Server methods

  /**
   * Add or update an MCP server
   */
  addMcpServer(name, serverData) {
    const config = this.read();
    if (!config.mcpServers) config.mcpServers = {};

    const { DEFAULT_MCP_SCOPE } = require('../constants');
    if (!serverData.scope) {
      serverData.scope = DEFAULT_MCP_SCOPE;
    }

    config.mcpServers[name] = {
      ...serverData,
      createdAt: config.mcpServers[name]?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.save(config);
    return true;
  }

  /**
   * Get all MCP servers
   */
  getAllMcpServers() {
    const config = this.read();
    return config.mcpServers || {};
  }

  /**
   * Get a specific MCP server
   */
  getMcpServer(name) {
    const servers = this.getAllMcpServers();
    return servers[name] || null;
  }

  /**
   * Update an MCP server
   */
  updateMcpServer(name, serverData) {
    const config = this.read();
    if (!config.mcpServers || !config.mcpServers[name]) return false;
    config.mcpServers[name] = {
      ...serverData,
      createdAt: config.mcpServers[name].createdAt,
      updatedAt: new Date().toISOString()
    };
    this.save(config);
    return true;
  }

  /**
   * Remove an MCP server
   */
  removeMcpServer(name) {
    const config = this.read();
    if (config.mcpServers && config.mcpServers[name]) {
      delete config.mcpServers[name];
      this.save(config);
      return true;
    }
    return false;
  }

  /**
   * Get the ais version at which the one-time migration last ran (or null)
   */
  getMigrationVersion() {
    const config = this.read();
    return (config.migration && config.migration.lastRunVersion) || null;
  }

  /**
   * Record the ais version at which the one-time migration last ran
   */
  setMigrationVersion(version) {
    const config = this.read();
    config.migration = { ...(config.migration || {}), lastRunVersion: version };
    this.save(config);
  }

  /**
   * Get configuration file paths
   */
  getConfigPaths() {
    return {
      global: this.globalConfigFile,
      globalDir: this.globalConfigDir
    };
  }
}

module.exports = GlobalConfigManager;
