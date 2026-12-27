const agents = [
  ...require('./google-qwen'),
  ...require('./opencode'),
  ...require('./clients'),
  ...require('./other-clients')
];
const byType = new Map(agents.map(agent => [agent.type, agent]));
const byCommand = new Map();
for (const agent of agents) {
  for (const command of [agent.command, ...agent.aliases]) {
    if (byCommand.has(command)) throw new Error('Duplicate agent command: ' + command);
    byCommand.set(command, agent);
  }
}

function publicAgents() {
  return agents.map(({ type, name, command, aliases, keyLabel, baseUrl, model, modelRequired,
    modelPlaceholder, hint, hintEn }) => ({
    type, name, command, aliases, keyLabel, baseUrl, model, modelRequired, modelPlaceholder, hint, hintEn
  }));
}

function validateAgent(agent, account) {
  if (!agent.baseUrl && account.apiUrl) throw new Error(`${agent.name} 不支持自定义地址 / Remove --base-url`);
  if (!agent.model && account.model) throw new Error(`${agent.name} 不支持设置默认模型 / Remove --model`);
  if (account.model != null && (typeof account.model !== 'string' ||
      /[\x00-\x1f\x7f]/.test(account.model) || account.model.startsWith('-') || account.model !== account.model.trim())) {
    throw new Error('模型名无效 / Invalid model ID');
  }
  if (agent.modelRequired && !account.model) throw new Error(`${agent.name} 需要模型 ID / Provide --model <id>`);
  if (account.authMode || account.envKey || account.customEnv && Object.keys(account.customEnv).length) {
    throw new Error(`${agent.name} 只支持内置的认证变量 / Use ${agent.keyLabel} without custom environment settings`);
  }
  agent.validate?.(account);
}

function prepareLaunch(agent, account, args, parent = process.env) {
  const launch = agent.prepare(account, args);
  const env = { ...parent };
  for (const key of launch.unset || []) delete env[key];
  Object.assign(env, launch.env);
  return { command: agent.binary || agent.command, args: launch.args, env };
}

module.exports = {
  agents, publicAgents, validateAgent, prepareLaunch,
  agentFor: type => byType.get(type),
  agentCommand: command => byCommand.get(String(command).toLowerCase())
};
