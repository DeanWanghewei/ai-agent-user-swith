const chalk = require('chalk');
const { sync: spawnSync } = require('cross-spawn');
const ConfigManager = require('../config');
const { agentFor } = require('../agents');
const { installedClient } = require('./agents');
const { clientFor, accountTool, parseTool, launchCommand, toolName, toolFlag, toolTypes } = require('../config/tools');
const { maskApiKey } = require('./helpers');
const { validateBaseUrl } = require('../config/validate');

const config = new ConfigManager();

function summary(account) {
  const group = account.activeModelGroup;
  const model = account.model || account.modelGroups?.[group]?.DEFAULT_MODEL;
  return [agentFor(account.type)?.name || account.type, group, model].filter(Boolean).join(' · ');
}

function displayEndpoint(account) {
  // Earlier releases accepted embedded credentials and query parameters.
  return validateBaseUrl(account.apiUrl) === true ? account.apiUrl : '[地址无效 / Invalid URL]';
}

function launchHint(type) {
  const client = clientFor(type);
  const command = chalk.cyan(launchCommand(type));
  if (!client || installedClient(client)) return command;
  const binary = client.binary || client.command;
  return command + chalk.yellow(`  · 请先安装或检查 PATH / Missing ${binary}`);
}

function reapplyHint(account) {
  return chalk.yellow(`待重新应用 / Reapply → ais use ${account.id}`);
}

function accountEntries(tool) {
  return Object.entries(config.getAllAccounts())
    .filter(([, account]) => !tool || accountTool(account.type) === tool)
    .sort(([, a], [, b]) => a.id - b.id);
}

function listAccounts(options = {}) {
  const tool = options.type && parseTool(options.type);
  const accounts = accountEntries(tool);
  const { activeAccounts, staleAccounts } = config.getProjectStatus();
  if (!accounts.length) {
    console.log(chalk.yellow(`没有匹配的账号 / No accounts. → ais add${tool ? ' -t ' + toolFlag(tool) : ''}`));
    return;
  }
  for (const [name, account] of accounts) {
    const type = accountTool(account.type);
    const active = activeAccounts[type] === name;
    const label = `[${account.id}] ${name}`;
    if (staleAccounts?.[type] === name) {
      console.log(chalk.yellow(`! ${label}`), chalk.gray(summary(account)), reapplyHint(account));
    } else {
      console.log(active ? chalk.green.bold(`● ${label}`) : `  ${label}`, chalk.gray(summary(account)));
    }
    const details = [displayEndpoint(account), account.email, account.description].filter(Boolean);
    if (details.length) console.log('    ' + details.join('  ·  '));
  }
  console.log(chalk.gray('● 项目已选 / In use    ais use <ID>    ais status'));
}

async function useAccount(nameOrId, options = {}) {
  const tool = options.type && parseTool(options.type);
  if (!nameOrId) {
    const entries = accountEntries(tool);
    const interactive = process.stdin.isTTY && process.stdout.isTTY;
    if (!entries.length) {
      if (interactive) {
        const { create } = await require('inquirer').prompt([{
          type: 'confirm', name: 'create', default: true,
          message: `暂无匹配账号，添加并在此项目使用？ / Add ${tool || 'an account'} and use here?`
        }]);
        if (create) return require('./add').addAccount(undefined, { type: tool, use: true });
        return;
      }
      throw new Error(`暂无匹配账号 / No accounts. → ais add${tool ? ' -t ' + toolFlag(tool) : ''} --use`);
    }
    if (!interactive) throw new Error('需要账号名或 ID / Use ais use <name-or-id>');
    const { activeAccounts, staleAccounts, activeAccount, projectRoot } = config.getProjectStatus();
    const choices = entries.map(([name, account]) => {
      const type = accountTool(account.type);
      const marker = staleAccounts?.[type] === name ? '  ! 待重新应用 / Reapply'
        : activeAccounts[type] === name ? '  ●' : '';
      return { name: `[${account.id}] ${name}   ${summary(account)}${marker}`, value: String(account.id) };
    });
    const selected = tool ? activeAccounts[tool] : activeAccount;
    const answer = await require('inquirer').prompt([{
      type: 'list', name: 'accountName', message: `切换账号 / Switch · ${projectRoot}`,
      default: Math.max(0, entries.findIndex(([name]) => name === selected)),
      choices: [...choices, { name: '取消 / Cancel', value: null }]
    }]);
    if (!answer.accountName) return;
    nameOrId = answer.accountName;
  }
  const account = config.getAccountByIdOrName(nameOrId);
  if (!account) throw new Error(`未找到账号 / Account not found: ${nameOrId} → ais ls`);
  if (tool && accountTool(account.type) !== tool) {
    throw new Error(`账号类型不匹配 / Expected ${tool}, got ${account.type} → ais ls -t ${options.type}`);
  }
  if (!config.setProjectAccount(account.name)) throw new Error('切换失败 / Switch failed');
  if (account.type === 'CCR') {
    const result = spawnSync('ccr', ['restart'], { stdio: 'inherit' });
    if (result.status !== 0) console.warn(chalk.yellow('请手动重启路由 / Run ccr restart'));
  }
  console.log(chalk.green(`✓ ${summary(account)} → ${account.name}`));
  console.log(chalk.gray(config.projectRoot()));
  console.log(`启动 / Launch → ${launchHint(account.type)}`);
}

function showStatus(options = {}) {
  const status = config.getProjectStatus();
  if (options.json) return console.log(JSON.stringify(status, null, 2));
  console.log(chalk.bold(`项目 / Project  ${status.projectRoot}`));
  const available = new Set(Object.values(config.getAllAccounts()).map(account => accountTool(account.type)));
  const tools = toolTypes.filter(tool => ['Codex', 'Claude'].includes(tool) || available.has(tool));
  const width = Math.max(13, ...tools.map(tool => toolName(tool).length + 1));
  for (const tool of tools) {
    const name = status.activeAccounts[tool];
    const label = toolName(tool);
    const type = toolFlag(tool);
    if (status.staleAccounts?.[tool]) {
      console.log('  ' + label.padEnd(width), chalk.yellow(name), reapplyHint(config.getAccount(name)));
      continue;
    }
    const next = available.has(tool) ? `ais use -t ${type}` : `ais add -t ${type} --use`;
    console.log('  ' + label.padEnd(width), name
      ? `${chalk.green(name)}  → ${launchHint(tool)}`
      : chalk.gray(`未绑定 / Unbound  → ${next}`));
  }
  return status;
}

function showCurrent(tool) {
  const account = config.getProjectAccount(tool && parseTool(tool));
  if (!account) throw new Error('未绑定账号 / No account selected → ais status');
  console.log(account.name);
}

function showInfo(tool) {
  const account = config.getProjectAccount(tool && parseTool(tool));
  if (!account) return showStatus();
  console.log(chalk.bold(`[${account.id}] ${account.name}  ·  ${summary(account)}`));
  console.log(`Project: ${account.projectRoot}`);
  console.log(`API Key: ${maskApiKey(account.apiKey)}`);
  const agent = agentFor(account.type);
  if (account.apiUrl || agent?.baseUrl) console.log(`Base URL: ${displayEndpoint(account) || agent.baseUrl}`);
  if (agent) {
    console.log(`Auth: ${agent.keyLabel} · 仅启动时传入 / At launch`);
    if (agent.hint) console.log(chalk.gray(agent.hint));
  }
  if (account.type === 'Codex') console.log(`Responses · env_key = ${account.envKey || 'AIS_USER_API_KEY'}`);
  if (account.type === 'Claude') console.log(`Auth: ${account.authMode === 'apiKey' ? 'ANTHROPIC_API_KEY' : 'ANTHROPIC_AUTH_TOKEN'}`);
  if (account.email) console.log(`Email: ${account.email}`);
  if (account.description) console.log(account.description);
  if (account.customEnv) console.log(`Custom env: ${Object.keys(account.customEnv).join(', ')}`);
  if (account.modelGroups) console.log(`Model groups: ${Object.keys(account.modelGroups).join(', ')}`);
  if (account.setAt) console.log(`Set at: ${account.setAt}`);
  const stale = config.getProjectStatus().staleAccounts?.[accountTool(account.type)];
  console.log(stale ? reapplyHint(account) : `启动 / Launch → ${launchHint(account.type)}`);
}

async function removeAccount(nameOrId) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('需要交互确认 / Remove accounts in an interactive terminal.');
  if (!nameOrId) {
    const entries = accountEntries();
    if (!entries.length) return console.log('暂无账号 / No accounts.');
    const answer = await require('inquirer').prompt([{
      type: 'list', name: 'id', message: '选择删除的账号 / Remove account',
      choices: [...entries.map(([name, data]) => ({
        name: `[${data.id}] ${name} · ${data.type}`, value: String(data.id)
      })), { name: '取消 / Cancel', value: null }]
    }]);
    if (!answer.id) return;
    nameOrId = answer.id;
  }
  const account = config.getAccountByIdOrName(nameOrId);
  if (!account) throw new Error(`Account not found / 未找到账号 ${nameOrId}`);
  const { confirm } = await require('inquirer').prompt([{
    type: 'confirm', name: 'confirm', default: false,
    message: `删除账号 ${account.name}？已生成的项目配置仍会保留。/ Delete account and keep project files?`
  }]);
  if (confirm && config.removeAccount(account.name)) console.log(chalk.green(`✓ 已删除 / Removed ${account.name}`));
}

function exportAccount(nameOrId) {
  const selected = config.getAccountByIdOrName(nameOrId);
  if (!selected) throw new Error(`Account not found / 未找到账号 ${nameOrId}`);
  const { name, ...account } = selected;
  // Same shape as the Web UI export so redirected output can be imported.
  console.log(JSON.stringify({ accounts: { [name]: account } }, null, 2));
}

module.exports = {
  addAccount: (...args) => require('./add').addAccount(...args),
  listAccounts, useAccount, showStatus, showInfo, removeAccount, showCurrent, exportAccount
};
