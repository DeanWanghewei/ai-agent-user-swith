const chalk = require('chalk');
const BaseAccountStrategy = require('./base-account');
const { WIRE_API_MODES } = require('../constants');

class CodexAccountStrategy extends BaseAccountStrategy {
  constructor() {
    super('Codex');
  }

  showConfigTips() {
    console.log(chalk.gray('Codex CLI 0.134+ · Responses API'));
    console.log(chalk.gray('Leave the URL blank for OpenAI. Bare hosts use /v1. (留空使用 OpenAI，仅填域名会自动补 /v1)'));
  }

  async collectTypeSpecificData() {
    return { wireApi: WIRE_API_MODES.RESPONSES };
  }

  showUsageInstructions(accountName) {
    super.showUsageInstructions(accountName);
    console.log(chalk.white('2. Start Codex with this project profile (使用项目配置启动 Codex)'));
    console.log(chalk.cyan('   ais codex\n'));
  }

  showPostSwitchMessage() {
    console.log(chalk.cyan('✓ Codex profile ready (项目配置已生成)，ais codex'));
  }
}

module.exports = CodexAccountStrategy;
