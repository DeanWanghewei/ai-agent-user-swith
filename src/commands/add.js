const chalk = require('chalk');
const inquirer = require('inquirer');
const ConfigManager = require('../config');
const { validateAccount, validateBaseUrl } = require('../config/validate');
const { agents, agentFor, validateAgent } = require('../agents');
const { installedClient } = require('./agents');
const { parseTool } = require('../config/tools');
const { createAccountStrategy } = require('../accounts');
const { promptForModelGroup } = require('./model');

const config = new ConfigManager();
const required = input => input.trim() !== '' || 'Required / 不能为空';

async function chooseType() {
  const { getPresets } = require('../presets');
  // Only refresh over the network after a preset was selected.
  const available = agents.map(agent => ({ agent, installed: installedClient(agent) }));
  const { type } = await inquirer.prompt([{
    type: 'list', name: 'type', message: '选择工具或预设 / Tool or preset',
    pageSize: 12,
    choices: [
      { name: 'Codex CLI   · OpenAI / Responses API', value: 'Codex' },
      { name: 'Claude Code · Anthropic / 自定义地址', value: 'Claude' },
      ...available.sort((a, b) => Number(b.installed) - Number(a.installed)).map(({ agent, installed }) => ({
        name: `${agent.name} · ${agent.keyLabel}${installed ? ' · 已安装' : ''}`, value: agent.type
      })),
      ...getPresets().map(p => ({ name: `Claude Code · ${p.name}`, value: `preset:${p.key}` })),
      'CCR', { name: 'Droids · 旧版项目配置 / Legacy', value: 'Droids' }, 'Other'
    ]
  }]);
  return type;
}

async function advancedSettings(data) {
  const extra = await inquirer.prompt([
    { name: 'email', message: 'Email (可选)' },
    { name: 'description', message: '描述 / Description' }
  ]);
  Object.assign(data, extra);
  if (data.type === 'Codex' || agentFor(data.type)) return;
  while (true) {
    const { key } = await inquirer.prompt([{
      name: 'key', message: '自定义环境变量名，回车结束 / Environment variable',
      validate: input => !input || /^[A-Z_][A-Z0-9_]*$/.test(input) || 'Invalid variable name'
    }]);
    if (!key) break;
    const { value } = await inquirer.prompt([{
      name: 'value', type: 'password', message: key, mask: '*', validate: required
    }]);
    data.customEnv ??= {};
    data.customEnv[key] = value;
  }
  if (data.type === 'Claude') {
    const group = await promptForModelGroup();
    if (Object.keys(group).length) {
      data.modelGroups = { default: { ...data.modelGroups?.default, ...group } };
      data.activeModelGroup = 'default';
    }
  }
}

async function saveAccount(name, account, options) {
  validateAccount({ ...account, name }, config.projectRoot());
  config.addAccount(name, account);
  const { id } = config.getAccount(name);
  console.log(chalk.green(`✓ 已保存 / Saved [${id}] ${name} · ${account.type}`));
  let apply = options.use;
  if (!apply && !options.keyStdin && !options.from) {
    const answer = await inquirer.prompt([{
      type: 'confirm', name: 'apply', default: true,
      message: `在当前项目使用？ / Use in ${config.projectRoot()}?`
    }]);
    apply = answer.apply;
  }
  if (apply) return require('./account').useAccount(String(id));
  console.log(`切换 / Switch → ais use ${id}`);
}

// Explicitly copy between clients that use a single OpenAI-compatible
// endpoint. Never send an existing key to a newly supplied host or carry
// arbitrary environment variables, inline settings or provider metadata.
function fromAccount(name, options) {
  if (!name?.trim() || !options.type || options.baseUrl !== undefined || options.keyStdin ||
      options.advanced || options.authMode !== undefined) {
    throw new Error('用法 / Use ais add <name> -t <tool> --from <ID> [--model <id>] [--use]');
  }
  name = name.trim();
  const source = config.getAccountByIdOrName(options.from);
  if (!source) throw new Error('未找到来源账号 / Source account not found → ais ls');
  if (config.accountExists(name)) throw new Error('账号名已存在，未覆盖 / Choose a new name');
  const type = parseTool(options.type);
  const supported = ['Codex', 'Qwen', 'OpenCode', 'Kilo', 'Aider', 'Goose'];
  if (!supported.includes(type) || !supported.includes(source.type)) {
    throw new Error(`--from 仅支持 / Supported clients: ${supported.join(', ')}`);
  }
  validateAccount(source, config.projectRoot());
  const { codexBaseUrl } = require('../generators/codex-generator');
  const apiUrl = source.type === 'Codex' ? codexBaseUrl(source.apiUrl) :
    (source.apiUrl || agentFor(source.type).baseUrl).replace(/\/+$/, '');
  const model = options.model?.trim() ?? (source.type === 'Aider' ? source.model.replace(/^openai\//, '') : source.model);
  const copy = { type, apiKey: source.apiKey, apiUrl, ...(model && { model }) };
  if (type === 'Codex') copy.wireApi = 'responses';
  const protocol = type === 'Codex' ? 'Responses API' : 'Chat Completions';
  console.log(chalk.gray(`独立副本 / Independent copy · ${source.name} → ${name} · ${apiUrl} · ${protocol}`));
  return saveAccount(name, copy, options);
}

async function addAccount(name, options = {}) {
  if (options.from !== undefined) return fromAccount(name, options);
  const batch = options.keyStdin;
  if (!batch && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new Error('请在终端添加，或使用管道 / Pipe an API key to ais add <name> -t <tool> --key-stdin');
  }
  if (batch && (!name || !options.type || options.advanced || process.stdin.isTTY)) {
    throw new Error('请通过管道提供单行密钥 / Pipe a key to ais add <name> -t <tool> --key-stdin');
  }
  const type = options.type ? parseTool(options.type) : await chooseType();
  if (type.startsWith('preset:')) {
    const { ensureFreshPresets } = require('../presets');
    await ensureFreshPresets();
    return addAccountFromPreset(type.slice(7), name, options);
  }
  if (options.authMode && (type !== 'Claude' || !['token', 'apiKey'].includes(options.authMode))) {
    throw new Error('Claude Code 认证 / Use --auth-mode apiKey or --auth-mode token with -t cc');
  }
  if (!name) {
    const answer = await inquirer.prompt([{ name: 'name', message: '账号名称 / Account name', validate: required }]);
    name = answer.name;
  }
  name = name.trim();
  if (!name) throw new Error('Name is required / 账号名不能为空');
  if (config.accountExists(name)) {
    if (batch) throw new Error(`Account already exists / 账号已存在，未覆盖 ${name}`);
    const { overwrite } = await inquirer.prompt([{
      type: 'confirm', name: 'overwrite', message: `覆盖已有账号 / Overwrite ${name}?`, default: false
    }]);
    if (!overwrite) return;
  }

  let { baseUrl, model, authMode } = options;
  const agent = agentFor(type);
  if (agent?.hint && !batch) console.log(chalk.gray(agent.hint));
  if (!batch && baseUrl === undefined && (!agent || agent.baseUrl)) {
    const { url } = await inquirer.prompt([{
      name: 'url', message: agent ? `Base URL (留空使用 ${agent.baseUrl})` : type === 'Codex'
        ? 'Base URL (留空使用 OpenAI，裸域名自动补 /v1 · Responses API)'
        : 'Base URL (使用默认地址请直接回车 / optional)',
      default: type === 'CCR' ? 'http://localhost:3000/v1/chat/completions' : '',
      filter: value => value.trim(), validate: value => validateBaseUrl(value, type)
    }]);
    baseUrl = url;
  }
  baseUrl = baseUrl?.trim() || '';
  const valid = validateBaseUrl(baseUrl, type);
  if (valid !== true) throw new Error(valid);
  if (agent) {
    if (!batch && agent.model && model === undefined) {
      const answer = await inquirer.prompt([{
        name: 'model', message: agent.modelRequired ? '模型 ID / Model ID' : '模型 / Model (可选)',
        filter: value => value.trim(), validate: value => !agent.modelRequired || required(value)
      }]);
      model = answer.model;
    }
    validateAgent(agent, { apiUrl: baseUrl, model: model?.trim() });
  }
  const defaultAuth = !baseUrl || /^https:\/\/api\.anthropic\.com\/*$/i.test(baseUrl) ? 'apiKey' : 'token';
  let apiKey;
  if (batch) {
    apiKey = require('fs').readFileSync(0, 'utf8').trim();
  } else {
    const { key } = await inquirer.prompt([{
      name: 'key', type: 'password', mask: '*', message: agent?.keyLabel || 'API Key', validate: required
    }]);
    apiKey = key.trim();
    if (type === 'Claude' && !authMode) {
      const answer = await inquirer.prompt([{
        type: 'list', name: 'authMode', message: '认证方式 / Authentication',
        default: defaultAuth,
        choices: [
          { name: 'Anthropic API Key  · x-api-key', value: 'apiKey' },
          { name: 'Bearer Token       · Authorization', value: 'token' }
        ]
      }]);
      authMode = answer.authMode;
    }
    if (model === undefined && ['Claude', 'Droids', 'Codex'].includes(type)) {
      const answer = await inquirer.prompt([{ name: 'model', message: '模型 / Model (可选，回车使用默认值)' }]);
      model = answer.model;
    }
  }
  const data = { type, apiKey, apiUrl: baseUrl };
  if (type === 'Codex') data.wireApi = 'responses';
  if (type === 'Claude') {
    data.authMode = authMode || defaultAuth;
    if (model?.trim()) {
      data.modelGroups = { default: { DEFAULT_MODEL: model.trim() } };
      data.activeModelGroup = 'default';
    }
  } else if (type === 'CCR') {
    Object.assign(data, await createAccountStrategy(type).collectTypeSpecificData(inquirer));
  } else if (model?.trim()) {
    data.model = model.trim();
  }
  if (options.advanced) await advancedSettings(data);
  return saveAccount(name, data, options);
}

function presetUrl(input) {
  if (typeof input !== 'string' || !input.trim()) return 'Base URL is required / 请输入服务地址';
  return validateBaseUrl(input.trim(), 'Claude');
}

// Confirm the destination before asking for a credential. An edited base URL
// can point to an unrelated gateway using a different API key.
async function addAccountFromPreset(presetKey, name, options = {}) {
  const { findRawPreset } = require('../presets');
  const { resolvePresetModels, materializeGroups } = require('../model-discovery');
  const preset = findRawPreset(presetKey);
  if (!preset?.modelGroups?.latest || !preset.modelGroups.balanced) {
    throw new Error('预设不可用 / Invalid preset');
  }
  const authMode = options.authMode ?? 'token';
  if (!['token', 'apiKey'].includes(authMode)) {
    throw new Error('Claude Code 认证 / Use --auth-mode apiKey or token');
  }
  const model = options.model?.trim();
  if (options.model !== undefined && (!model || /[\r\n\0]/.test(model))) {
    throw new Error('模型名无效 / Model names must be single-line strings.');
  }

  console.log(chalk.bold.cyan(`Claude Code · ${preset.name}`));
  if (!name) {
    const answer = await inquirer.prompt([{
      name: 'accountName', message: '账号名称 / Account name', default: preset.key, validate: required
    }]);
    name = answer.accountName;
  }
  name = name.trim();
  if (!name) throw new Error('Name is required / 账号名不能为空');
  if (config.accountExists(name)) {
    const { overwrite } = await inquirer.prompt([{
      type: 'confirm', name: 'overwrite', message: `覆盖已有账号 / Overwrite ${name}?`, default: false
    }]);
    if (!overwrite) return;
  }

  let apiUrl = options.baseUrl;
  if (apiUrl === undefined) {
    const answer = await inquirer.prompt([{
      name: 'apiUrl', message: '确认或修改服务地址 / Base URL',
      default: presetUrl(preset.apiUrl) === true ? preset.apiUrl : undefined,
      filter: input => input.trim(), validate: presetUrl
    }]);
    apiUrl = answer.apiUrl;
  }
  const valid = presetUrl(apiUrl);
  if (valid !== true) throw new Error(valid);
  apiUrl = apiUrl.trim();
  if (options.baseUrl !== undefined) console.log(chalk.gray(`Base URL: ${apiUrl}`));
  if (apiUrl !== preset.apiUrl) {
    console.log(chalk.gray('自定义地址，跳过预设服务的模型查询 / Custom URL, skipping model discovery.'));
  }

  const { apiKey } = await inquirer.prompt([{
    type: 'password', name: 'apiKey', message: 'API Key', mask: '*', validate: required
  }]);
  const account = {
    type: 'Claude', apiKey: apiKey.trim(), apiUrl, authMode,
    description: preset.description || '', customEnv: { ...preset.customEnv }
  };
  validateAccount(account, config.projectRoot());

  // An explicit model needs no authenticated network request. Keep the preset
  // groups intact so a later refresh does not overwrite the user's choice.
  const discovery = model ? null : await resolvePresetModels(preset, account.apiKey, {
    apiUrl, authMode: options.authMode
  });
  const groups = materializeGroups(preset, discovery?.values);
  const modelGroups = { latest: groups.latest.config, balanced: groups.balanced.config };
  if (model) {
    modelGroups.custom = { ...modelGroups.latest, DEFAULT_MODEL: model };
    account.activeModelGroup = 'custom';
  } else {
    console.log(chalk.gray(discovery.source === 'live' ? '已获取在线模型 / Live models' : '使用预设推荐 / Preset models'));
    const { active } = await inquirer.prompt([{
      type: 'list', name: 'active', message: '激活模型组 / Active model group',
      choices: [
        ...['latest', 'balanced'].map(value => ({
          name: `${groups[value].label} (${value}) · ${modelGroups[value].DEFAULT_MODEL}`, value
        })),
        { name: '新建自定义模型组 / New custom model group', value: '__custom__' }
      ],
      default: preset.defaultActiveGroup
    }]);
    account.activeModelGroup = active;
    if (active === '__custom__') {
      const { customGroupName } = await inquirer.prompt([{
        name: 'customGroupName', message: '自定义模型组名称 / Custom group name', default: 'custom',
        filter: value => value.trim(),
        validate: value => value && !['latest', 'balanced', '__proto__', 'constructor', 'prototype'].includes(value)
          ? true : '请换一个名称 / Choose another group name'
      }]);
      const group = await promptForModelGroup();
      if (Object.keys(group).length) {
        modelGroups[customGroupName] = group;
        account.activeModelGroup = customGroupName;
      } else {
        console.log(chalk.yellow('未输入模型，已选择 balanced / Using balanced'));
        account.activeModelGroup = 'balanced';
      }
    }
  }
  account.modelGroups = modelGroups;
  if (options.advanced) {
    Object.assign(account, await inquirer.prompt([
      { name: 'email', message: 'Email (可选)' },
      { name: 'description', message: '描述 / Description', default: account.description }
    ]));
  }
  return saveAccount(name, account, options);
}

module.exports = { addAccount, addAccountFromPreset };
