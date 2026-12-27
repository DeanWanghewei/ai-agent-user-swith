const fs = require('fs');
const os = require('os');
const path = require('path');
const spawn = require('cross-spawn');
const { once } = require('events');
const ConfigManager = require('../config');
const { MODEL_KEYS } = require('../constants');
const { AUTH_KEYS, checkBinding } = require('../config/binding');
const { agentFor, prepareLaunch } = require('../agents');
const { accountTool, parseTool, toolFlag } = require('../config/tools');

const PROVIDER_KEYS = ['CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'];

async function runNative(command, args, env) {
  const child = spawn(command, args, { stdio: 'inherit', env });
  const relay = signal => child.kill(signal);
  const signals = ['SIGTERM', 'SIGHUP', 'SIGINT'];
  for (const signal of signals) process.on(signal, relay);
  try {
    const [status, signal] = await once(child, 'exit');
    process.exitCode = status ?? (128 + (os.constants.signals[signal] || 1));
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`未找到 ${command} / Install ${command} and check PATH → ais doctor`);
    }
    throw error;
  } finally {
    for (const signal of signals) process.off(signal, relay);
  }
}

async function launchClaude(args, overrides) {
  const env = { ...process.env };
  for (const key of [...AUTH_KEYS, ...MODEL_KEYS, ...PROVIDER_KEYS, 'CLAUDE_CODE_OAUTH_TOKEN']) delete env[key];
  // Claude may ignore a parent directory's settings outside a Git repository,
  // then load stale credentials or routing from the user settings over env.
  // Supply only account overrides, never project hooks or permissions.
  const selected = {};
  for (const [key, value] of Object.entries(overrides)) {
    if (/^(ANTHROPIC_|CLAUDE_CODE_)/.test(key) || ['DEFAULT_MODEL', 'ENABLE_TOOL_SEARCH'].includes(key)) {
      selected[key] = String(value);
      env[key] = String(value);
    }
  }
  for (const key of PROVIDER_KEYS) selected[key] ??= '0';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ais-cc-'));
  const file = path.join(dir, 'settings.json');
  try {
    fs.writeFileSync(file, JSON.stringify({ env: selected }), { flag: 'wx', mode: 0o600 });
    return await runNative('claude', ['--settings', file, ...args], env);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function launch(toolName, args) {
  const tool = parseTool(toolName);
  const codex = tool === 'Codex';
  const agent = agentFor(tool);
  const binary = agent ? agent.binary || agent.command : codex ? 'codex' : 'claude';
  if (args.length === 1 && ['--version', '--help', '-h', '-V'].includes(args[0])) {
    return runNative(binary, args, process.env);
  }
  const flags = args.includes('--') ? args.slice(0, args.indexOf('--')) : args;
  if (codex && flags.some(arg => /^(-p|--profile(?:=|$))/.test(arg))) {
    throw new Error('ais codex 已指定项目 profile，请移除 --profile / -p');
  }
  if (tool === 'Claude' && flags.some(arg => /^--settings(?:=|$)/.test(arg))) {
    throw new Error('ais cc 使用 --settings 隔离账号，请移除该参数或直接使用 claude');
  }
  if (codex && ['features', 'doctor', 'login', 'logout', 'update', 'completion'].includes(args[0])) {
    throw new Error(`请直接运行原生管理命令 / Run codex ${args[0]} without an AIS profile`);
  }

  const config = new ConfigManager();
  let account = config.getProjectAccount(tool);
  const type = toolFlag(tool);
  const interactive = !args.length && process.stdin.isTTY && process.stdout.isTTY;
  if (!account && interactive) {
    const { useAccount, addAccount } = require('./account');
    if (Object.values(config.getAllAccounts()).some(a => accountTool(a.type) === tool)) {
      await useAccount(undefined, { type });
    } else {
      console.log(`首次启动 / Set up ${tool} · ${config.projectRoot()}`);
      await addAccount(undefined, { type, use: true });
    }
    account = config.getProjectAccount(tool);
    if (!account) return;
  }
  if (!account) throw new Error(`${tool} 未绑定 / Run ais use -t ${type} or ais add -t ${type} --use`);

  let binding;
  try {
    binding = checkBinding(account);
  } catch (error) {
    if (!interactive || error.code !== 'AIS_STALE_BINDING') throw error;
    const { reapply } = await require('inquirer').prompt([{
      type: 'confirm', name: 'reapply', default: false,
      message: `项目配置已变动，重新应用 ${account.name} 并启动？ / Reapply and launch? · ${account.projectRoot}`
    }]);
    if (!reapply) return;
    await require('./account').useAccount(String(account.id), { type });
    account = config.getProjectAccount(tool);
    if (!account) throw error;
    binding = checkBinding(account);
  }
  if (agent) {
    const native = prepareLaunch(agent, account, args);
    return runNative(native.command, native.args, native.env);
  }
  if (!codex) return launchClaude(args, binding.overrides);
  return runNative('codex', ['--profile', binding.profileName, ...args], {
    ...process.env, [binding.envKey]: account.apiKey
  });
}

module.exports = { launch, checkBinding };
