const chalk = require('chalk');
const inquirer = require('inquirer');
const ConfigManager = require('../config');
const { maskEnvValue } = require('./helpers');
const { envScope, validKey, validValue } = require('../config/claude-settings');

const config = new ConfigManager();
const invalidName = 'Invalid name / 变量名应使用大写字母、数字和下划线，不能以数字开头';

function requireTerminal() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('需要交互式终端 / Use ais env set or ais env unset in scripts.');
  }
}

function settings(level = 'user') {
  const scope = envScope(config, level);
  return {
    ...scope,
    save() {
      if (scope.save()) console.log(chalk.green(`✓ 已保存 / Saved (${level}) · ${scope.file}`));
      else console.log(chalk.gray('没有变更 / No changes.'));
    }
  };
}

async function chooseSettings() {
  requireTerminal();
  const choices = [{ name: '用户 / User · all projects', value: 'user' }];
  if (config.findProjectRoot()) choices.unshift({ name: '项目 / Project', value: 'project' });
  const { level } = await inquirer.prompt([{
    type: 'list', name: 'level', message: '选择配置范围 / Level', choices
  }]);
  return settings(level);
}

function displayValue(key, value) {
  if (value === '') return '(空值 / empty)';
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
    return '(无效值 / invalid value)';
  }
  if (/auth|cookie|headers?|passwd|bearer/i.test(key) || /:\/\/[^/\s]*@/.test(value)) return '******';
  return String(maskEnvValue(key, String(value)));
}

function printSettings({ level, file, env }, overrides = {}) {
  console.log(chalk.bold(level === 'project' ? '\n项目 / Project' : '\n用户 / User'), chalk.gray(file));
  if (!Object.keys(env).length) console.log(chalk.gray('  未配置 / None'));
  for (const [key, value] of Object.entries(env)) {
    const note = Object.hasOwn(overrides, key) ? chalk.gray('  (项目已覆盖 / overridden by project)') : '';
    console.log(`  ${chalk.cyan(key)} = ${chalk.yellow(displayValue(key, value))}${note}`);
  }
}

async function listEnv() {
  const project = config.findProjectRoot() && settings('project');
  if (project) printSettings(project);
  else console.log(chalk.gray('未绑定项目 / No project selected → ais use'));
  printSettings(settings('user'), project?.env);
}

async function showEnv(key, { level } = {}) {
  // Read legacy mixed-case variables too. An empty project value explicitly
  // shadows the user value (notably the inactive Claude credential).
  const levels = level !== undefined ? [level] : config.findProjectRoot() ? ['project', 'user'] : ['user'];
  for (const candidate of levels) {
    const scope = settings(candidate);
    if (!Object.hasOwn(scope.env, key)) continue;
    printSettings({ ...scope, env: { [key]: scope.env[key] } });
    return;
  }
  throw new Error(`未找到变量 / Variable not found: ${key} → ais env list`);
}

async function setEnv(key, value, { level } = {}) {
  if (!validKey(key)) throw new Error(invalidName);
  if (!validValue(value)) throw new Error('请输入非空值 / Value required. To remove a variable, use ais env unset.');
  const scope = settings(level);
  scope.env[key] = value;
  scope.save();
}

async function unsetEnv(key, { level } = {}) {
  const scope = settings(level);
  if (!Object.hasOwn(scope.env, key)) {
    throw new Error(`未找到变量 / Variable not found (${scope.level}): ${key} → ais env list`);
  }
  delete scope.env[key];
  scope.save();
}

async function confirm(message) {
  const answer = await inquirer.prompt([{ type: 'confirm', name: 'confirm', message, default: false }]);
  return answer.confirm;
}

async function promptKey() {
  const { key } = await inquirer.prompt([{
    name: 'key', message: '变量名 / Variable name', filter: value => value.trim(),
    validate: value => validKey(value) || invalidName
  }]);
  return key;
}

async function promptValue(key, previous) {
  // Do not use an existing credential as an Inquirer default: it is echoed.
  const editing = previous !== undefined;
  const { value } = await inquirer.prompt([{
    type: 'password', name: 'value', mask: '*',
    message: `${key} · 新值 / Value${editing ? ' (回车保留 / Enter to keep)' : ''}`,
    validate: input => (editing && input === '') || validValue(input) || '请输入非空值 / Value required'
  }]);
  return editing && value === '' ? previous : value.trim();
}

async function addEnv() {
  const scope = await chooseSettings();
  printSettings(scope);
  const key = await promptKey();
  if (Object.hasOwn(scope.env, key) && !await confirm(`覆盖 / Overwrite ${key}?`)) return;
  scope.env[key] = await promptValue(key);
  scope.save();
}

async function chooseKey(env) {
  const { key } = await inquirer.prompt([{
    type: 'list', name: 'key', message: '选择变量 / Variable', choices: Object.keys(env)
  }]);
  return key;
}

async function removeEnv() {
  const scope = await chooseSettings();
  if (!Object.keys(scope.env).length) return printSettings(scope);
  const key = await chooseKey(scope.env);
  if (!await confirm(`删除 / Remove ${key}?`)) return;
  delete scope.env[key];
  scope.save();
}

async function clearEnv({ level } = {}) {
  const scope = settings(level);
  requireTerminal();
  const keys = Object.keys(scope.env);
  if (!keys.length) return printSettings(scope);
  if (!await confirm(`清空全部 ${keys.length} 个变量 / Clear all variables in ${scope.file}?`)) return;
  for (const key of keys) delete scope.env[key];
  scope.save();
}

async function editEnv({ level } = {}) {
  const scope = settings(level);
  requireTerminal();
  const { env } = scope;
  while (true) {
    printSettings(scope);
    const choices = [{ name: '添加 / Add', value: 'add' }];
    if (Object.keys(env).length) choices.push(
      { name: '编辑 / Edit', value: 'edit' },
      { name: '删除 / Remove', value: 'remove' }
    );
    choices.push(
      { name: '保存并退出 / Save and exit', value: 'save' },
      { name: '取消 / Cancel', value: 'cancel' }
    );
    const { action } = await inquirer.prompt([{
      type: 'list', name: 'action', message: '选择操作 / Action', choices
    }]);
    if (action === 'save') return scope.save();
    if (action === 'cancel') return;
    const key = action === 'add' ? await promptKey() : await chooseKey(env);
    if (action === 'remove') {
      if (await confirm(`删除 / Remove ${key}?`)) delete env[key];
    } else if (action === 'add' && Object.hasOwn(env, key)) {
      console.log(chalk.yellow('变量已存在，请选择编辑 / Already exists. Choose Edit.'));
    } else {
      env[key] = await promptValue(key, env[key]);
    }
  }
}

module.exports = { listEnv, addEnv, setEnv, removeEnv, unsetEnv, showEnv, clearEnv, editEnv };
