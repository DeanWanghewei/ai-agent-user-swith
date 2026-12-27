const which = require('which');
const chalk = require('chalk');
const { clients } = require('../config/tools');

// PATH lookup only. Listing clients must not invoke external programs,
// load account files or ask an unconfigured user to log in.
function installedClient(client) {
  return !!which.sync(client.binary || client.command, { nothrow: true });
}

function listAgents({ installed = false, json = false } = {}) {
  const entries = clients.map(client => {
    const binary = client.binary || client.command;
    return {
      type: client.type, name: client.name, command: client.command, binary,
      installed: installedClient(client), baseUrl: client.baseUrl, model: client.model,
      aliases: client.aliases || (client.type === 'Claude' ? ['claude'] : []),
      key: client.keyLabel, modelRequired: !!client.modelRequired
    };
  }).filter(client => !installed || client.installed);
  if (json) return console.log(JSON.stringify(entries, null, 2));
  console.log(chalk.bold('Agent 列表 / Agents   ● 已安装 / Found on PATH'));
  for (const entry of entries) {
    const state = entry.installed ? chalk.green('●') : chalk.gray('○');
    const cmd = entry.command !== entry.binary ? `${entry.command} (${entry.binary})` : entry.command;
    const model = entry.modelRequired ? '  --model <id>' : '';
    console.log(`${state} ${entry.name.padEnd(19)} ${cmd.padEnd(23)} ${entry.key}${model}`);
  }
  if (!entries.length) console.log('未找到已安装的 Agent / No supported clients found on PATH.');
  console.log(chalk.gray('\nais add <name> -t <tool> [--model <id>] --use  →  ais <tool>'));
  console.log(chalk.gray('例如 / Example   ais add work -t gemini --use  →  ais gemini'));
}

module.exports = { listAgents, installedClient };
