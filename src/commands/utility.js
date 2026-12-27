const path = require('path');
const chalk = require('chalk');
const spawn = require('cross-spawn');
const ConfigManager = require('../config');
const { CodexGenerator } = require('../generators');
const { checkBinding } = require('../config/binding');
const { launchCommand, clients, toolFlag, toolName } = require('../config/tools');

const config = new ConfigManager();

function showPaths() {
  const { global, project } = config.getConfigPaths();
  const root = config.projectRoot();
  const codex = new CodexGenerator(root);
  console.log(`AIS          ${global}`);
  console.log(`Project      ${project}`);
  console.log(`Claude user  ${require('../config/claude-settings').getClaudeUserConfigPath()}`);
  console.log(`Claude Code  ${path.join(root, '.claude', 'settings.local.json')}`);
  console.log(`Codex        ${codex.describe({}).profilePath}`);
  console.log(`Profile      ${path.join(root, '.codex-profile')}`);
  console.log(`Droids       ${path.join(root, '.droids', 'config.json')}`);
}

function doctor({ fix = false } = {}) {
  const { inspectLegacyCodex } = require('../config/legacy-codex');
  console.log(chalk.bold(`本地诊断 / Local checks · ${config.projectRoot()}`));
  console.log(chalk.gray('仅检查本地配置和 CLI 版本，不发送模型请求 / No API calls'));
  const problem = message => {
    console.log(chalk.yellow(`  ! ${message}`));
    process.exitCode = 1;
  };

  const legacy = inspectLegacyCodex({ fix });
  if (legacy.backupPath) {
    console.log(chalk.green(`✓ 已修复 ${legacy.count} 个旧版 AIS provider · 备份 / Backup: ${legacy.backupPath}`));
    console.log(chalk.yellow('旧配置和备份可能包含明文密钥，请妥善保管 / Check legacy credentials'));
  } else if (legacy.count) {
    problem(`${legacy.path} 存在旧版 AIS wire_api = "chat"。备份并修复 → ais doctor --fix`);
  }
  if (legacy.manualCount) problem(`请手动检查 / Review wire_api = "chat" in ${legacy.path}`);

  const { activeAccounts, byTool } = config.projectConfig.getSelection();
  const tools = {};
  for (const client of clients) {
    if (activeAccounts[client.type] || ['Codex', 'Claude'].includes(client.type)) {
      tools[client.type] = client.binary || client.command;
    }
  }
  if (activeAccounts.Droids) tools.Droids = 'droid';
  for (const [tool, command] of Object.entries(tools)) {
    const account = byTool[tool];
    const cli = spawn.sync(command, ['--version'], { timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const version = cli.stdout?.trim().split('\n')[0] || '';
    console.log(chalk.cyan(`${toolName(tool)}  ·  ${account?.name || '未绑定 / Unbound'}`));
    if (cli.status !== 0) {
      const message = `无法运行 / Cannot run ${command} --version · 检查 PATH`;
      if (account) problem(message);
      else console.log(chalk.gray(`  ${message}`));
    } else {
      console.log(`  ${version}`);
      const minor = version.match(/\b0\.(\d+)\./);
      if (tool === 'Codex' && minor && Number(minor[1]) < 134 && account) {
        problem('此 profile 需要 Codex CLI >= 0.134.0 / Upgrade Codex CLI');
      }
    }
    if (!account) {
      console.log(chalk.gray(`  → ais use -t ${toolFlag(tool)}`));
      continue;
    }
    try {
      const binding = checkBinding(account);
      if (binding.profilePath) console.log(`  ${binding.profilePath}  ·  Responses`);
      if (cli.status === 0) {
        const message = binding.agent ? '绑定有效，启动时传入 / Applied at launch' : '项目配置匹配 / Config matches';
        console.log(chalk.green(`  ✓ ${message} → ${launchCommand(tool)}`));
      }
    } catch (error) {
      problem(error.message);
    }
  }
  if (!Object.keys(activeAccounts).length) console.log('尚未选择账号 / Get started → ais add --use');
}

function startUI(options = {}) {
  const UIServer = require('../ui-server');
  new UIServer().start(options);
}

module.exports = { showPaths, doctor, startUI };
