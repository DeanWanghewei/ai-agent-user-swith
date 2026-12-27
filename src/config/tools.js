const { agents, agentFor, agentCommand } = require('../agents');

const clients = [
  { type: 'Codex', name: 'Codex CLI', command: 'codex', keyLabel: 'API Key (Responses)', baseUrl: 'https://api.openai.com/v1', model: true },
  { type: 'Claude', name: 'Claude Code', command: 'cc', binary: 'claude', keyLabel: 'API Key / Bearer', baseUrl: 'https://api.anthropic.com', model: true },
  ...agents
];
const byTool = new Map(clients.map(client => [client.type, client]));
const toolTypes = [...byTool.keys(), 'Droids'];

// Only CCR and legacy Other accounts share Claude Code's files.
function accountTool(type) {
  return type === 'CCR' || type === 'Other' ? 'Claude' : type;
}

function parseTool(input) {
  const flag = String(input).toLowerCase();
  if (flag === 'cc' || flag === 'claude') return 'Claude';
  if (flag === 'codex') return 'Codex';
  if (flag === 'droid' || flag === 'droids') return 'Droids';
  const agent = agentFor(input) || agentCommand(flag) || agents.find(item => item.type.toLowerCase() === flag);
  if (agent) return agent.type;
  throw new Error('未知工具 / Unknown agent → ais agents');
}

function clientFor(type) {
  return byTool.get(accountTool(type));
}

function toolName(type) {
  return clientFor(type)?.name || type;
}

function toolFlag(type) {
  return clientFor(type)?.command || 'droids';
}

function launchCommand(type) {
  return type === 'Droids' ? 'droid' : 'ais ' + toolFlag(type);
}

module.exports = { clientFor, accountTool, parseTool, launchCommand, toolName, toolFlag, toolTypes, clients };
