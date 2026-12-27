#!/usr/bin/env node

const { program } = require('commander');
const chalk = require('chalk');
const { agents, agentCommand } = require('./agents');
const { clients, toolName } = require('./config/tools');
const { listAgents } = require('./commands/agents');
const { launch } = require('./commands/launch');
const {
  addAccount,
  listAccounts,
  useAccount,
  showInfo,
  showStatus,
  removeAccount,
  showCurrent,
  showPaths,
  exportAccount,
  doctor,
  startUI,
  listModelGroups,
  addModelGroup,
  useModelGroup,
  removeModelGroup,
  showModelGroup,
  refreshModelGroups,
  addMcpServer,
  listMcpServers,
  showMcpServer,
  updateMcpServer,
  removeMcpServer,
  enableMcpServer,
  disableMcpServer,
  showEnabledMcpServers,
  syncMcpConfig,
  testMcpServer,
  listEnv,
  addEnv,
  setEnv,
  removeEnv,
  unsetEnv,
  showEnv,
  clearEnv,
  editEnv
} = require('./commands');

// Package info
const packageJson = require('../package.json');

program
  .name('ais')
  .description('AI Account Switch · 按项目管理 Codex、Claude Code、Gemini、OpenCode 等 Agent 账号')
  .version(packageJson.version)
  .showSuggestionAfterError()
  .addHelpText('after', `
快速开始 / Quick start
  ais agents --installed
  ais add work -t codex --use
  ais add team -t cc --use
  ais status
  ais codex exec "Review this change"
  ais cc -p "Summarize this project"

直接运行 ais 打开菜单。Run ais <command> --help for options.`);

program.command('agents').alias('tools')
  .description('列出支持的 Agent，检查本机安装 / List supported agents and local CLIs')
  .option('--installed', '仅显示 PATH 中的工具 / Only installed clients')
  .option('--json', '输出 JSON / Output JSON')
  .action(listAgents);

const toolHelp = 'codex, cc, gemini, qwen, opencode, kimi, copilot, … → ais agents';
program.command('add [name]')
  .description('添加账号 / Add an account')
  .option('-t, --type <tool>', toolHelp)
  .option('--base-url <url>', '自定义 API 地址 / Base URL')
  .option('--model <model>', '默认模型 / Default model')
  .option('--auth-mode <mode>', 'Claude Code: apiKey | token')
  .option('--from <name-or-id>', '复用 OpenAI 兼容账号的密钥和原地址 / Copy key and endpoint to another client')
  .option('--key-stdin', '从管道读取密钥 / Read a key from stdin, requires name and -t')
  .option('--use', '保存后选用于当前项目 / Apply to this project')
  .option('--advanced', '邮箱、描述、环境变量与模型组 / Advanced prompts')
  .action(addAccount);

program.command('list').alias('ls')
  .description('列出账号，标记本项目已选账号 / List accounts')
  .option('-t, --type <tool>', toolHelp)
  .action(listAccounts);

program.command('use [name-or-id]')
  .description('为当前项目切换账号 / Switch a project account')
  .option('-t, --type <tool>', toolHelp)
  .action(useAccount);

program.command('status')
  .description('查看各工具绑定及启动命令 / Show project bindings')
  .option('--json', '输出无密钥的项目状态 / Print project state as JSON')
  .action(showStatus);

program.command('codex [args...]')
  .description('启动 Codex CLI，透传原生参数 / Launch Codex CLI');
program.command('cc [args...]').alias('claude')
  .description('启动 Claude Code，透传原生参数 / Launch Claude Code');

for (const agent of agents) {
  program.command(agent.command + ' [args...]')
    .aliases(agent.aliases)
    .description(`启动 / Launch ${agent.name}`);
}

program.command('info [tool]')
  .description('查看账号详情 / Show account details [tool]')
  .action(showInfo);

// Remove account command
program
  .command('remove [name-or-id]')
  .alias('rm')
  .description('Remove an account by name or ID (通过名称或ID删除账号)')
  .action(removeAccount);

// Show current account command
program
  .command('current [tool]')
  .description('显示指定工具或最近使用的账号 / Current account [tool]')
  .action(showCurrent);

// Show configuration paths
program
  .command('paths')
  .description('Show configuration file paths (显示配置文件路径)')
  .action(showPaths);

// Export account configuration
program
  .command('export <name-or-id>')
  .description('Export account configuration as JSON by name or ID (通过名称或ID导出账号配置为 JSON)')
  .action(exportAccount);

// Diagnostic command
program
  .command('doctor')
  .description('本地检查项目配置与 CLI 版本 / Local diagnostics')
  .option('--fix', '备份并修复旧 AIS Codex chat 配置 / Back up and repair legacy AIS providers')
  .action(doctor);

// Web UI command
program
  .command('ui')
  .description('Start web-based account manager UI (启动基于 Web 的账号管理界面)')
  .option('--no-open', '不自动打开浏览器 / Do not open browser')
  .action(startUI);

// Model management commands
const modelCommand = program
  .command('model')
  .description('Manage model groups for current project account (管理当前项目账号的模型组)');

modelCommand
  .command('list')
  .alias('ls')
  .description('List all model groups for current account (列出当前账号的所有模型组)')
  .action(listModelGroups);

modelCommand
  .command('add [name]')
  .description('Add a new model group (添加新模型组)')
  .action(addModelGroup);

modelCommand
  .command('use <name>')
  .description('Switch to a different model group (切换到不同的模型组)')
  .action(useModelGroup);

modelCommand
  .command('remove [name]')
  .alias('rm')
  .description('Remove a model group (删除模型组)')
  .action(removeModelGroup);

modelCommand
  .command('show [name]')
  .description('Show model group configuration (显示模型组配置)')
  .action(showModelGroup);

modelCommand
  .command('refresh [name]')
  .description('Refresh preset model groups to the latest models, with confirmation (刷新预设模型组至最新模型,需确认)')
  .option('-y, --yes', 'Apply without asking for confirmation (跳过确认直接应用)')
  .action(refreshModelGroups);

// MCP management commands
const mcpCommand = program
  .command('mcp')
  .description('Manage MCP (Model Context Protocol) servers (管理 MCP 服务器)');

mcpCommand
  .command('add [name]')
  .description('Add a new MCP server (添加新的 MCP 服务器)')
  .action(addMcpServer);

mcpCommand
  .command('list')
  .alias('ls')
  .description('List all MCP servers (列出所有 MCP 服务器)')
  .action(listMcpServers);

mcpCommand
  .command('show [name]')
  .description('Show MCP server details (显示 MCP 服务器详情)')
  .action(showMcpServer);

mcpCommand
  .command('update [name]')
  .description('Update MCP server configuration (更新 MCP 服务器配置)')
  .action(updateMcpServer);

mcpCommand
  .command('remove [name]')
  .alias('rm')
  .description('Remove an MCP server (删除 MCP 服务器)')
  .action(removeMcpServer);

mcpCommand
  .command('enable [name]')
  .description('Activate MCP server for current project (为当前项目激活 MCP 服务器)')
  .option('-s, --scope <scope>', 'Scope: local (default), project, or user (作用范围: local(默认), project, user)')
  .action(enableMcpServer);

mcpCommand
  .command('disable [name]')
  .description('Deactivate MCP server for current project (为当前项目停用 MCP 服务器)')
  .action(disableMcpServer);

mcpCommand
  .command('enabled')
  .description('Show active MCP servers for current project (显示当前项目激活的 MCP 服务器)')
  .action(showEnabledMcpServers);

mcpCommand
  .command('sync')
  .description('Sync MCP configuration (bidirectional: import from .mcp.json and export to .mcp.json) (双向同步 MCP 配置)')
  .action(syncMcpConfig);

mcpCommand
  .command('test [name]')
  .description('Test MCP server availability (测试 MCP 服务器可用性)')
  .action(testMcpServer);

// Environment variable management commands
const envCommand = program
  .command('env')
  .description('Manage Claude environment variables (管理 Claude 环境变量)');

envCommand
  .command('list')
  .alias('ls')
  .description('List all environment variables from project and user configs (列出项目和用户配置中的所有环境变量)')
  .action(listEnv);

envCommand
  .command('add')
  .description('Add or update an environment variable interactively (交互式添加或更新环境变量)')
  .action(addEnv);

envCommand
  .command('set <key> <value>')
  .description('Set an environment variable (non-interactive) (设置环境变量,非交互式)')
  .option('-l, --level <level>', 'Configuration level: project or user (default: user) (配置级别: project 或 user,默认: user)')
  .action(setEnv);

envCommand
  .command('remove')
  .alias('rm')
  .description('Remove an environment variable interactively (交互式删除环境变量)')
  .action(removeEnv);

envCommand
  .command('unset <key>')
  .description('Remove an environment variable by key (non-interactive) (通过键名删除环境变量,非交互式)')
  .option('-l, --level <level>', 'Configuration level: project or user (default: user) (配置级别: project 或 user,默认: user)')
  .action(unsetEnv);

envCommand
  .command('show <key>')
  .description('Show an environment variable value (显示环境变量值)')
  .option('-l, --level <level>', 'Configuration level: project or user (if not specified, searches both) (配置级别: project 或 user,未指定则搜索两者)')
  .action(showEnv);

envCommand
  .command('clear')
  .description('Clear all environment variables at a level (清空某个级别的所有环境变量)')
  .option('-l, --level <level>', 'Configuration level: project or user (default: user) (配置级别: project 或 user,默认: user)')
  .action(clearEnv);

envCommand
  .command('edit')
  .description('Edit environment variables interactively (交互式编辑环境变量)')
  .option('-l, --level <level>', 'Configuration level: project or user (default: user) (配置级别: project 或 user,默认: user)')
  .action(editEnv);

async function menu() {
  const { activeAccounts, staleAccounts } = showStatus();
  const config = new (require('./config'))();
  const choices = [];
  for (const { type: tool } of clients) {
    if (staleAccounts?.[tool]) {
      const id = config.getAccount(staleAccounts[tool]).id;
      choices.push({ name: `重新应用 / Reapply ${tool} · ${staleAccounts[tool]}`,
        value: () => useAccount(String(id), { type: tool }) });
    } else if (activeAccounts[tool]) {
      choices.push({ name: `启动 ${toolName(tool)} · ${activeAccounts[tool]}`,
        value: () => launch(tool, []) });
    }
  }
  if (Object.keys(config.getAllAccounts()).length) {
    choices.push({ name: '切换项目账号 / Switch account', value: () => useAccount() });
  }
  choices.push(
    { name: '添加账号 / Add account', value: () => addAccount() },
    { name: '网页管理 / Web UI', value: () => startUI() },
    { name: '已支持的 Agent / Agents', value: () => listAgents() },
    { name: '检查配置 / Diagnostics', value: () => doctor() },
    { name: '查看全部命令 / Help', value: () => program.outputHelp() },
    { name: '退出 / Exit', value: () => {} }
  );
  const { action } = await require('inquirer').prompt([{
    type: 'list', name: 'action', message: '选择操作 / Action', choices, pageSize: Math.min(choices.length, 12)
  }]);
  return action();
}

async function main() {
  const [, , command, ...args] = process.argv;
  // Forward native flags (including --help), stdin and stdout without
  // Commander consuming options or a migration prompt interrupting a pipe.
  if (['codex', 'cc', 'claude'].includes(command) || agentCommand(command)) return launch(command, args);
  const interactive = process.stdin.isTTY && process.stdout.isTTY;
  if (interactive && (!command || ['add', 'use'].includes(command)) && !args.some(arg => ['-h', '--help'].includes(arg))) {
    try {
      await require('./migration').maybeRunMigration();
    } catch (error) {
      console.error(chalk.yellow(`Migration check skipped: ${error.message}`));
    }
  }
  if (!command) return interactive ? menu() : program.outputHelp();
  await program.parseAsync(process.argv);
}

main().catch(error => {
  console.error(chalk.red(`✗ ${error.message}`));
  process.exitCode = 1;
});
