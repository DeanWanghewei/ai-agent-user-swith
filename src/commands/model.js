const chalk = require('chalk');
const inquirer = require('inquirer');
const { isDeepStrictEqual } = require('util');
const ConfigManager = require('../config');
const { MODEL_KEYS, GROUP_ENV_KEYS } = require('../constants');
const { validateAccount } = require('../config/validate');
const { runSwitch } = require('../config/switch-transaction');
const ClaudeGenerator = require('../generators/claude-generator');

const config = new ConfigManager();
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);

function requireTerminal() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('需要交互式终端 / Run this command in an interactive terminal.');
  }
}

function checkName(name) {
  if (typeof name !== 'string' || !name.trim() || /[\x00-\x1f\x7f]/.test(name) ||
      ['__proto__', 'constructor', 'prototype'].includes(name)) {
    throw new Error('模型组名称无效 / Invalid model group name');
  }
}

function modelAccount(explicitName) {
  const project = config.getProjectAccount('Claude');
  const name = explicitName ?? project?.name;
  if (!name) throw new Error('未绑定 Claude Code / Select a Claude Code account → ais use -t cc');
  const account = config.getAccount(name);
  if (!account) throw new Error(`账号不存在 / Account not found: ${name} → ais ls -t cc`);
  if (account.type !== 'Claude') {
    throw new Error('仅支持 Claude Code 账号 / Select a Claude Code account → ais use -t cc');
  }
  const groups = account.modelGroups ?? {};
  if (!isRecord(groups) || Object.values(groups).some(group => !isRecord(group))) {
    throw new Error('模型组数据无效 / Invalid model groups. Please check the account in ais ui.');
  }
  return { name, account, groups, root: project?.name === name ? project.projectRoot : null };
}

function requireGroup(groups, name) {
  checkName(name);
  if (!Object.hasOwn(groups, name)) {
    const choices = Object.keys(groups).join(', ') || 'ais model add';
    throw new Error(`模型组不存在 / Model group not found: ${name} → ${choices}`);
  }
}

function displayField(key, value) {
  // Imported groups can carry arbitrary extra fields, including credentials.
  if (![...MODEL_KEYS, ...GROUP_ENV_KEYS].includes(key)) return '******';
  return typeof value === 'string' || typeof value === 'number' ? value : '(invalid)';
}

function printGroup(name, account) {
  const active = account.activeModelGroup === name;
  console.log(active ? chalk.green.bold(`● ${name} (当前 / active)`) : chalk.cyan(name));
  const fields = Object.entries(account.modelGroups[name]);
  if (!fields.length) console.log(chalk.gray('  空配置 / Empty group'));
  for (const [key, value] of fields) {
    console.log(`  ${chalk.cyan(key)}: ${displayField(key, value)}`);
  }
}

function saveModels(scope, groups, activeModelGroup, apply = true) {
  const { name, account, root } = scope;
  // A prompt or provider request may have outlived a concurrent Web UI edit.
  const previousAccount = root && config.getProjectAccount('Claude');
  if (!isDeepStrictEqual(config.getAccount(name), account) ||
      (root && previousAccount?.name !== name)) {
    throw new Error('账号已变化，请重试 / Account changed. Please retry.');
  }
  const next = { ...account, modelGroups: groups, activeModelGroup };
  validateAccount(next, root);
  if (activeModelGroup) {
    requireGroup(groups, activeModelGroup);
    const group = groups[activeModelGroup];
    if (MODEL_KEYS.some(key => group[key] !== undefined &&
        (typeof group[key] !== 'string' || /[\r\n\0]/.test(group[key])))) {
      throw new Error('模型名无效 / Model names must be single-line strings.');
    }
  }
  // A model change does not select another account or touch MCP. Revert the
  // local settings if the global account store cannot be updated.
  runSwitch(write => {
    if (apply && root) {
      const generator = new ClaudeGenerator(root);
      write([generator.claudeConfigFile], () => generator.generateModels(next));
    }
    if (!isDeepStrictEqual(account, next)) {
      write([config.getConfigPaths().global], () => config.addAccount(name, next));
    }
    return true;
  });
  if (apply && root && config.getProjectStatus().staleAccounts?.Claude) {
    console.warn(chalk.yellow(`其他账号设置仍待应用 / Reapply remaining changes → ais use ${account.id}`));
  }
}

async function promptForModelGroup() {
  requireTerminal();
  console.log(chalk.cyan('模型配置 / Models · 留空使用 DEFAULT_MODEL / Leave blank to inherit'));
  const fields = await inquirer.prompt(MODEL_KEYS.map(name => ({
    name, message: name, type: 'input', filter: value => value.trim()
  })));
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value));
}

function listModelGroups() {
  const { name, account, groups } = modelAccount();
  console.log(chalk.bold(`Claude Code · ${name}`));
  const names = Object.keys(groups);
  if (!names.length) console.log(chalk.yellow('暂无模型组 / No model groups → ais model add'));
  for (const group of names) printGroup(group, account);
}

function showModelGroup(name) {
  const { account, groups } = modelAccount();
  name ??= account.activeModelGroup;
  if (!name) throw new Error('暂无当前模型组 / No active group → ais model list');
  requireGroup(groups, name);
  printGroup(name, account);
}

async function confirm(message) {
  const { ok } = await inquirer.prompt([{ type: 'confirm', name: 'ok', message, default: false }]);
  return ok;
}

async function addModelGroup(name) {
  const scope = modelAccount();
  requireTerminal();
  if (name === undefined) {
    const answer = await inquirer.prompt([{
      type: 'input', name: 'groupName', message: '模型组名称 / Model group name',
      validate: value => !!value.trim() || '请输入名称 / Name required'
    }]);
    name = answer.groupName;
  }
  name = name.trim();
  checkName(name);
  const { groups, account } = scope;
  if (Object.hasOwn(groups, name) && !await confirm(`覆盖模型组 / Overwrite group ${name}?`)) return;
  const group = await promptForModelGroup();
  if (!Object.keys(group).length) {
    console.log(chalk.yellow('未输入模型，已取消 / No models entered. Nothing changed.'));
    return;
  }
  const current = account.activeModelGroup;
  const activate = !current || !Object.hasOwn(groups, current) || current === name || await confirm(`设为当前模型组 / Activate ${name}?`);
  saveModels(scope, { ...groups, [name]: group }, activate ? name : current, activate);
  console.log(chalk.green(`✓ 模型组已保存 / Saved: ${name}${activate ? ' (active)' : ''}`));
}

async function useModelGroup(name) {
  const scope = modelAccount();
  requireGroup(scope.groups, name);
  saveModels(scope, scope.groups, name);
  console.log(chalk.green(`✓ 已切换模型组 / Active model group: ${name} · ${scope.name}`));
}

async function removeModelGroup(name) {
  const scope = modelAccount();
  const { account, groups } = scope;
  if (!Object.keys(groups).length) throw new Error('暂无模型组 / No model groups → ais model add');
  if (name !== undefined) requireGroup(groups, name);
  requireTerminal();
  if (name === undefined) {
    const answer = await inquirer.prompt([{
      type: 'list', name: 'groupName', message: '选择要删除的模型组 / Model group to remove',
      choices: Object.keys(groups)
    }]);
    name = answer.groupName;
  }
  requireGroup(groups, name);
  if (!await confirm(`删除模型组 / Remove group ${name}?`)) return;
  const remaining = { ...groups };
  delete remaining[name];
  const active = account.activeModelGroup === name;
  const next = active ? Object.keys(remaining)[0] || null : account.activeModelGroup;
  saveModels(scope, remaining, next, active);
  console.log(chalk.green(`✓ 已删除 / Removed: ${name}`));
  if (active) console.log(chalk.cyan(`当前模型组 / Active: ${next || '(none)'}`));
}

async function refreshModelGroups(name, options = {}) {
  const { effectivePresets, ensureFreshPresets } = require('../presets');
  const { resolvePresetModels, materializeGroups } = require('../model-discovery');
  const scope = modelAccount(name);
  const { account, name: accountName } = scope;
  validateAccount(account, scope.root);

  // Best-effort remote registry refresh; silently continues offline.
  await ensureFreshPresets();

  // The display lookup has already replaced $latest/$haiku with fallbacks.
  // Match by endpoint on the raw presets so live discovery can still win.
  const baseUrl = typeof account.apiUrl === 'string' && account.apiUrl.replace(/\/+$/, '');
  const preset = baseUrl && effectivePresets().find(item => item.apiUrl === baseUrl);
  if (!preset) {
    throw new Error('未匹配预设提供商 / Not a preset account. Use ais model add.');
  }

  console.log(chalk.bold.cyan(`\n🔄 Refresh models — '${accountName}' (${preset.name})`));
  const { values, source } = await resolvePresetModels(preset, account.apiKey, {
    apiUrl: baseUrl, authMode: account.authMode
  });
  if (source === 'live') {
    console.log(chalk.green(`✓ Live model list fetched from provider (实时获取模型列表成功)`));
  } else {
    console.log(chalk.yellow('⚠ 使用预设推荐值 / Using registry or built-in recommendations.'));
    console.log(chalk.gray('  You can retry later or edit manually via "ais model add".'));
  }

  const proposed = materializeGroups(preset, values);
  const groups = { ...scope.groups };
  for (const [groupName, { config: fields }] of Object.entries(proposed)) {
    checkName(groupName);
    const current = Object.hasOwn(groups, groupName) ? groups[groupName] : {};
    const changes = Object.entries(fields).filter(([key, value]) => current[key] !== value);
    if (!changes.length) continue;
    console.log(chalk.cyan(`  ${groupName}`));
    for (const [key, value] of changes) {
      const from = current[key] === undefined ? '(unset)' : displayField(key, current[key]);
      console.log(`    ${key}: ${from} → ${displayField(key, value)}`);
    }
    groups[groupName] = { ...current, ...fields };
  }
  if (isDeepStrictEqual(groups, scope.groups)) {
    console.log(chalk.green('✓ 模型配置已是最新 / Already up to date.'));
    return;
  }

  if (!options.yes) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      throw new Error('未应用变更 / Nothing changed. Run interactively or pass --yes.');
    }
    if (!await confirm(`应用到账号 / Apply changes to ${accountName}?`)) return;
  }

  const active = account.activeModelGroup || preset.defaultActiveGroup;
  const apply = active !== account.activeModelGroup || groups[active] !== scope.groups[active];
  saveModels(scope, groups, active, apply);
  console.log(chalk.green(`✓ 模型组已刷新 / Refreshed: ${accountName}`));
}

module.exports = {
  promptForModelGroup,
  listModelGroups,
  addModelGroup,
  useModelGroup,
  removeModelGroup,
  showModelGroup,
  refreshModelGroups
};
