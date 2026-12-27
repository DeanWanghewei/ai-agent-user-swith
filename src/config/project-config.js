/**
 * Project Configuration Manager
 * Handles project-specific configuration operations
 */
const fs = require('fs');
const path = require('path');
const { accountTool, toolTypes } = require('./tools');
const { managedEnv } = require('./managed-env');
const { readConfig, saveConfig } = require('./storage');

class ProjectConfigManager {
  constructor(globalConfig) {
    this.globalConfig = globalConfig;
    this.projectConfigFilename = '.ais-project-config';
  }

  /**
   * Get project configuration file path
   */
  getProjectConfigPath(projectRoot = this.globalConfig.projectRoot()) {
    return path.join(projectRoot, this.projectConfigFilename);
  }

  /**
   * Read project configuration
   */
  read(projectRoot = this.globalConfig.projectRoot()) {
    const projectConfigFile = this.getProjectConfigPath(projectRoot);
    if (!fs.existsSync(projectConfigFile)) {
      return null;
    }

    return readConfig(projectConfigFile);
  }

  save(projectConfig, projectRoot = this.globalConfig.projectRoot()) {
    saveConfig(this.getProjectConfigPath(projectRoot), projectConfig);
  }

  // Old files only have activeAccount. Derive its tool on read, and only
  // persist the new map on the next successful switch.
  getActiveAccounts(projectConfig = this.read(), accounts = this.globalConfig.getAllAccounts()) {
    const result = {};
    if (!projectConfig) return result;
    const bindings = projectConfig.activeAccounts;
    if (bindings) {
      for (const tool of toolTypes) {
        const name = bindings[tool];
        if (typeof name === 'string' && Object.hasOwn(accounts, name) &&
            accountTool(accounts[name].type) === tool &&
            (projectConfig.accountIds?.[tool] == null || projectConfig.accountIds[tool] === accounts[name].id)) {
          result[tool] = name;
        }
      }
    } else {
      const name = projectConfig.activeAccount;
      if (typeof name === 'string' && Object.hasOwn(accounts, name)) {
        result[accountTool(accounts[name].type)] = name;
      }
    }
    return result;
  }

  setAccount(accountName, projectRoot = this.globalConfig.projectRoot()) {
    const accounts = this.globalConfig.getAllAccounts();
    if (!Object.hasOwn(accounts, accountName)) return false;
    const account = accounts[accountName];
    const existing = this.read(projectRoot) || {};
    const activeAccounts = this.getActiveAccounts(existing, accounts);
    const accountIds = {};
    const setAtByTool = {};
    for (const tool of Object.keys(activeAccounts)) {
      accountIds[tool] = accounts[activeAccounts[tool]].id;
      setAtByTool[tool] = existing.setAtByTool?.[tool] ?? existing.setAt;
    }
    const tool = accountTool(account.type);
    const setAt = new Date().toISOString();
    this.save({
      enabledMcpServers: [],
      ...existing,
      activeAccount: accountName,
      activeAccounts: { ...activeAccounts, [tool]: accountName },
      accountIds: { ...accountIds, [tool]: account.id },
      ...(tool === 'Claude' ? { managedEnv: managedEnv(account.customEnv) } : {}),
      projectPath: projectRoot,
      setAt,
      setAtByTool: { ...setAtByTool, [tool]: setAt }
    }, projectRoot);
    return true;
  }

  // Read one consistent pair of project and global files, even when the
  // project has several tools. Never expose account data in status JSON.
  getSelection(projectRoot = this.globalConfig.projectRoot()) {
    const project = this.read(projectRoot);
    const accounts = this.globalConfig.getAllAccounts();
    const activeAccounts = this.getActiveAccounts(project, accounts);
    const byTool = {};
    let recent = null;
    for (const [tool, name] of Object.entries(activeAccounts)) {
      byTool[tool] = {
        ...accounts[name], name, projectRoot,
        ...(tool === 'Claude' ? { managedEnv: project.managedEnv } : {}),
        setAt: project.setAtByTool?.[tool] || project.setAt
      };
      if (name === project.activeAccount) recent = byTool[tool];
    }
    return { byTool, activeAccounts, recent, managedEnv: project?.managedEnv };
  }

  getAccount(projectRoot = this.globalConfig.projectRoot(), tool) {
    const { byTool, recent } = this.getSelection(projectRoot);
    return tool ? byTool[tool] || null : recent;
  }

  // MCP Server methods for project

  /**
   * Get project's enabled MCP servers
   */
  getMcpServers(projectRoot = this.globalConfig.projectRoot()) {
    try {
      const projectConfig = this.read(projectRoot);
      if (!projectConfig) {
        return [];
      }
      return projectConfig.enabledMcpServers || [];
    } catch (error) {
      return [];
    }
  }

  /**
   * Check if MCP server is enabled in current project
   */
  isMcpServerEnabled(serverName, projectRoot = this.globalConfig.projectRoot()) {
    try {
      const projectConfig = this.read(projectRoot);
      if (!projectConfig) {
        return false;
      }

      return projectConfig.enabledMcpServers &&
             projectConfig.enabledMcpServers.includes(serverName);
    } catch (error) {
      return false;
    }
  }

  /**
   * Enable MCP server for current project with scope
   */
  enableMcpServer(serverName, scope, projectRoot = this.globalConfig.projectRoot()) {
    const projectConfigFile = this.getProjectConfigPath(projectRoot);
    if (!fs.existsSync(projectConfigFile)) {
      throw new Error('Project not configured. Run "ais use" first.');
    }

    const data = fs.readFileSync(projectConfigFile, 'utf8');
    const projectConfig = JSON.parse(data);

    // Update server scope in global config
    const globalConfig = this.globalConfig.read();
    if (globalConfig.mcpServers[serverName]) {
      globalConfig.mcpServers[serverName].scope = scope;
      this.globalConfig.save(globalConfig);
    }

    // Handle different scopes
    const { MCP_SCOPES } = require('../constants');
    if (scope === MCP_SCOPES.LOCAL) {
      if (!projectConfig.enabledMcpServers) projectConfig.enabledMcpServers = [];
      if (!projectConfig.enabledMcpServers.includes(serverName)) {
        projectConfig.enabledMcpServers.push(serverName);
      }
    } else if (scope === MCP_SCOPES.PROJECT) {
      if (!projectConfig.projectMcpServers) projectConfig.projectMcpServers = {};
      const server = this.globalConfig.getMcpServer(serverName);
      projectConfig.projectMcpServers[serverName] = {
        ...server,
        scope: MCP_SCOPES.PROJECT
      };

      if (!projectConfig.enabledMcpServers) projectConfig.enabledMcpServers = [];
      if (!projectConfig.enabledMcpServers.includes(serverName)) {
        projectConfig.enabledMcpServers.push(serverName);
      }
    } else if (scope === MCP_SCOPES.USER) {
      if (!projectConfig.enabledMcpServers) projectConfig.enabledMcpServers = [];
      if (!projectConfig.enabledMcpServers.includes(serverName)) {
        projectConfig.enabledMcpServers.push(serverName);
      }
    }

    this.save(projectConfig, projectRoot);
    return true;
  }

  /**
   * Disable MCP server for current project
   */
  disableMcpServer(serverName, projectRoot = this.globalConfig.projectRoot()) {
    const projectConfig = this.read(projectRoot);
    if (!projectConfig) {
      throw new Error('Project not configured. Run "ais use" first.');
    }

    if (!projectConfig.enabledMcpServers) return false;

    const index = projectConfig.enabledMcpServers.indexOf(serverName);
    if (index > -1) {
      projectConfig.enabledMcpServers.splice(index, 1);
      this.save(projectConfig, projectRoot);
      return true;
    }
    return false;
  }

  /**
   * Remove MCP server from current project's enabled list
   */
  removeMcpServer(serverName, projectRoot = this.globalConfig.projectRoot()) {
    try {
      const projectConfig = this.read(projectRoot);
      if (!projectConfig) {
        return false;
      }

      if (!projectConfig.enabledMcpServers) return false;

      const index = projectConfig.enabledMcpServers.indexOf(serverName);
      if (index > -1) {
        projectConfig.enabledMcpServers.splice(index, 1);
        this.save(projectConfig, projectRoot);
        return true;
      }
      return false;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get all available MCP servers including project-scoped ones
   */
  getAllMcpServers(projectRoot = this.globalConfig.projectRoot()) {
    const globalServers = this.globalConfig.getAllMcpServers();

    try {
      const projectConfig = this.read(projectRoot);
      if (!projectConfig) {
        return globalServers;
      }

      // Merge global and project servers
      const allServers = { ...globalServers };

      if (projectConfig.projectMcpServers) {
        Object.entries(projectConfig.projectMcpServers).forEach(([name, server]) => {
          allServers[name] = server;
        });
      }

      return allServers;
    } catch (error) {
      return globalServers;
    }
  }
}

module.exports = ProjectConfigManager;
