/**
 * ConfigManager - Facade for configuration management
 * Delegates to specialized managers for global, project, and MCP configuration
 */
const GlobalConfigManager = require('./config/global-config');
const ProjectConfigManager = require('./config/project-config');
const MCPManager = require('./mcp/mcp-manager');
const { createGenerator } = require('./generators');
const { GITIGNORE_ENTRIES } = require('./constants');
const { agentFor } = require('./agents');
const { accountTool } = require('./config/tools');
const { validateAccount } = require('./config/validate');
const { checkBinding } = require('./config/binding');
const fs = require('fs');
const path = require('path');

class ConfigManager {
  constructor() {
    this.globalConfig = new GlobalConfigManager();
    this.projectConfig = new ProjectConfigManager(this.globalConfig);
    this.mcpManager = new MCPManager(this.globalConfig, this.projectConfig);
  }

  findProjectRoot(startDir) {
    return this.globalConfig.findProjectRoot(startDir);
  }

  getAccountByIdOrName(idOrName) {
    return this.globalConfig.getAccountByIdOrName(idOrName);
  }

  addAccount(name, accountData) {
    return this.globalConfig.addAccount(name, accountData);
  }

  getAllAccounts() {
    return this.globalConfig.getAllAccounts();
  }

  getAccount(name) {
    return this.globalConfig.getAccount(name);
  }

  removeAccount(name) {
    return this.globalConfig.removeAccount(name);
  }

  accountExists(name) {
    return this.globalConfig.accountExists(name);
  }

  projectRoot() {
    return this.globalConfig.projectRoot();
  }

  getProjectAccount(tool) {
    return this.projectConfig.getAccount(this.projectRoot(), tool);
  }

  getProjectStatus() {
    const projectRoot = this.projectRoot();
    const { byTool, activeAccounts, recent } = this.projectConfig.getSelection(projectRoot);
    const status = { projectRoot, activeAccounts, activeAccount: recent?.name ?? null };
    for (const [tool, name] of Object.entries(activeAccounts)) {
      try {
        checkBinding(byTool[tool]);
      } catch {
        status.staleAccounts ??= {};
        status.staleAccounts[tool] = name;
      }
    }
    return status;
  }

  setProjectAccount(accountName) {
    const { runSwitch } = require('./config/switch-transaction');
    const account = this.getAccount(accountName);
    if (!account) return false;
    const projectRoot = this.projectRoot();
    const selected = { ...account, name: accountName };
    validateAccount(selected, projectRoot);
    const tool = accountTool(account.type);
    const { byTool, managedEnv } = this.projectConfig.getSelection(projectRoot);
    // Keep the snapshot even when the previously bound account was deleted.
    const previousAccount = byTool[tool] ?? (tool === 'Claude' && managedEnv ? { managedEnv } : null);
    const generator = agentFor(account.type) ? null : createGenerator(account.type, projectRoot);
    let outputs = generator ? [generator.claudeConfigFile] : [];
    if (account.type === 'Codex') {
      outputs = [generator.describe(selected).profilePath, path.join(projectRoot, '.codex-profile')];
    } else if (account.type === 'Droids') {
      outputs = [generator.droidsConfigFile];
    } else if (account.type === 'CCR' && account.ccrConfig) {
      outputs.unshift(generator.ccrConfigFile);
    }
    return runSwitch(write => {
      if (fs.existsSync(path.join(projectRoot, '.git'))) {
        write([path.join(projectRoot, '.gitignore')], () => this.addToGitignore(projectRoot));
      }
      if (generator) write(outputs, () => generator.generate(selected, { previousAccount }));
      // A user-managed MCP file belongs to the explicit MCP workflow.
      const mcp = path.join(projectRoot, '.mcp.json');
      if (accountTool(account.type) === 'Claude' && account.type !== 'CCR' &&
          !fs.lstatSync(mcp, { throwIfNoEntry: false })) {
        write([mcp], () => this.mcpManager.generateMcpJson(account, projectRoot));
      }
      const project = this.projectConfig.getProjectConfigPath(projectRoot);
      return write([project], () => this.projectConfig.setAccount(accountName, projectRoot));
    });
  }

  addMcpServer(name, serverData) {
    return this.globalConfig.addMcpServer(name, serverData);
  }

  getAllMcpServers() {
    return this.globalConfig.getAllMcpServers();
  }

  getMcpServer(name) {
    return this.globalConfig.getMcpServer(name);
  }

  updateMcpServer(name, serverData) {
    return this.globalConfig.updateMcpServer(name, serverData);
  }

  removeMcpServer(name) {
    return this.globalConfig.removeMcpServer(name);
  }

  getProjectMcpServers() {
    return this.projectConfig.getMcpServers();
  }

  isMcpServerEnabledInCurrentProject(serverName) {
    return this.projectConfig.isMcpServerEnabled(serverName);
  }

  removeMcpServerFromCurrentProject(serverName) {
    return this.projectConfig.removeMcpServer(serverName);
  }

  enableProjectMcpServer(serverName, scope) {
    return this.projectConfig.enableMcpServer(serverName, scope);
  }

  disableProjectMcpServer(serverName) {
    return this.projectConfig.disableMcpServer(serverName);
  }

  getEnabledMcpServers() {
    return this.mcpManager.getEnabledServers();
  }

  getAllAvailableMcpServers() {
    return this.mcpManager.getAllServers();
  }

  getClaudeUserConfigPath() {
    return this.mcpManager.getClaudeUserConfigPath();
  }

  importMcpServersFromClaudeConfig(projectRoot) {
    return this.mcpManager.importFromClaudeConfig(projectRoot);
  }

  importMcpServersFromFile(projectRoot) {
    return this.mcpManager.importFromFile(projectRoot);
  }

  syncMcpConfig() {
    return this.mcpManager.syncConfig();
  }

  generateClaudeConfig(account, projectRoot) {
    const generator = createGenerator(account.type, projectRoot || process.cwd());
    generator.generate(account);
  }

  generateClaudeConfigWithMcp(account, projectRoot) {
    projectRoot = projectRoot || process.cwd();
    const generator = createGenerator(account.type, projectRoot);
    generator.generate(account);
    this.mcpManager.generateMcpJson(account, projectRoot);
  }

  generateCodexConfig(account, projectRoot) {
    const generator = createGenerator(account.type, projectRoot || process.cwd());
    return generator.generate(account);
  }

  generateDroidsConfig(account, projectRoot) {
    const generator = createGenerator(account.type, projectRoot || process.cwd());
    generator.generate(account);
  }

  generateCCRConfig(account, projectRoot) {
    const generator = createGenerator(account.type, projectRoot || process.cwd());
    generator.generateCCRConfig?.(account) || generator.generate(account);
  }

  generateClaudeConfigForCCR(account, projectRoot) {
    const generator = createGenerator(account.type, projectRoot || process.cwd());
    generator.generateClaudeConfigForCCR?.(account) || generator.generate(account);
  }

  addToGitignore(projectRoot = process.cwd()) {
    if (!fs.existsSync(path.join(projectRoot, '.git'))) return false;
    const { saveWithMode } = require('./config/switch-transaction');
    const file = path.join(projectRoot, '.gitignore');
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (stat && (!stat.isFile() || stat.nlink !== 1)) {
      throw new Error(`Unsafe .gitignore / 未覆盖链接或非普通文件 ${file}`);
    }
    const bytes = stat ? fs.readFileSync(file) : Buffer.alloc(0);
    const text = bytes.toString('utf8');
    const entries = new Set(text.split('\n').map(line => line.trim()));
    const missing = GITIGNORE_ENTRIES.filter(entry => !entries.has(entry));
    if (!missing.length) return false;
    // Renaming a temporary file must not bypass a read-only .gitignore.
    if (stat) fs.accessSync(file, fs.constants.W_OK);

    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const gap = text ? (text.endsWith('\n') ? eol : eol + eol) : '';
    const additions = ['# AIS (AI Account Switch) - Local configuration files', ...missing, ''];
    const updated = Buffer.concat([bytes, Buffer.from(gap + additions.join(eol))]);
    saveWithMode(file, updated, stat?.mode ?? (0o666 & ~process.umask()));
    return true;
  }

  getConfigPaths() {
    return {
      ...this.globalConfig.getConfigPaths(),
      project: this.projectConfig.getProjectConfigPath()
    };
  }
}

const { WIRE_API_MODES, DEFAULT_WIRE_API, ACCOUNT_TYPES, MCP_SCOPES, DEFAULT_MCP_SCOPE } = require('./constants');

module.exports = ConfigManager;
module.exports.WIRE_API_MODES = WIRE_API_MODES;
module.exports.DEFAULT_WIRE_API = DEFAULT_WIRE_API;
module.exports.ACCOUNT_TYPES = ACCOUNT_TYPES;
module.exports.MCP_SCOPES = MCP_SCOPES;
module.exports.DEFAULT_MCP_SCOPE = DEFAULT_MCP_SCOPE;
