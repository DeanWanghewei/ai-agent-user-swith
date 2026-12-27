# Commands 模块说明

## 目录结构

```text
commands/
├── add.js         # 添加账号，交互选项和预设
├── account.js     # 项目绑定、状态和账号管理
├── agents.js      # 支持列表与本机 PATH 检测
├── launch.js      # 各工具的原生启动和配置核对
├── model.js       # Claude Code 模型组
├── env.js         # Claude Code 环境变量
├── mcp.js         # MCP 服务器
├── utility.js     # 路径、诊断、Web UI
├── helpers.js     # 敏感信息遮罩
└── index.js       # 导出 Commander 使用的命令
```

## 模块职责

### add.js 和 account.js

- `addAccount(name, options)` 支持 `-t, --type`、`--base-url`、`--model`、`--auth-mode`、`--use`、`--advanced`。交互式添加支持 Claude 协议预设。`--key-stdin` 要求名称、类型和管道中的单行密钥，禁止静默覆盖。
- `listAccounts(options)` 和 `useAccount(nameOrId, options)` 支持按工具筛选。使用 `-t cc` 或 `-t codex` 可分别选择项目账号。
- `showStatus({ json })` 输出项目路径与各工具绑定。`showInfo(tool)` 和 `showCurrent(tool)` 省略工具名时查询最近切换的账号。
- `removeAccount(nameOrId)` 删除账号，`exportAccount(nameOrId)` 导出含敏感信息的账号 JSON。

### agents.js 和 src/agents

`ais agents` 仅读取程序定义和 PATH。`src/agents/index.js` 注册扩展工具，`publicAgents()` 只返回网页需要的非敏感元数据。每个工具定义账号类型、命令、原生程序、凭据标签、可选的别名、模型与地址能力。添加、导入、编辑、绑定和启动均使用 `validateAgent`。`prepare(account, args)` 只构造本次启动需要的参数、环境和待清除的变量名。原生程序和变量名称只能来自内置定义。

`ais add <新名称> -t <工具> --from <名称或 ID>` 可在 Codex、OpenCode、Kilo、Qwen、Aider、Goose 之间复制密钥、原地址与模型。各副本独立保存，复制不接受 `--base-url`。

### launch.js

`src/index.js` 在解析其他命令之前，将各工具启动命令的原生参数传给 `launch(toolName, argv)`。启动器、`ais doctor`、`ais status` 和 Web UI 共用 `src/config/binding.js` 的 `checkBinding(account)`。只有需要重新应用的工具会进入 `staleAccounts`。无参数的交互启动可以确认后重新应用，脚本遇到配置不一致时直接报错。

- 只在启动时注入凭据的扩展工具不生成配置文件，`ais use` 只保存绑定并处理 Git 忽略项。`ais <tool>` 每次读取最新账号，透传标准流和退出码。
- Codex CLI 0.134.0 及以上使用独立的 Responses profile。启动器设置 `--profile` 并向子进程提供密钥，不允许重复指定 profile。
- Claude Code 从 `getLaunchEnv(account)` 读取账号专用配置，子进程清理冲突的认证、地址和模型变量。通过私有的临时 `--settings` 文件明确覆盖连接设置，退出时清理。其他自定义变量保留在 `.claude/settings.local.json`。

### model.js、env.js 和 mcp.js

`ais model` 通过 `getProjectAccount('Claude')` 获取项目的 Claude Code 账号，支持 `list`、`add`、`use`、`remove`、`show` 和 `refresh`。`ais env` 管理 Claude Code 环境变量。`ais mcp` 管理服务器及项目启用状态。

### utility.js

- `showPaths()` 显示当前项目和各工具的配置位置。
- `doctor({ fix })` 默认只执行本地检查。`ais doctor --fix` 先备份全局 `config.toml`，只把可识别的旧 AIS provider 的 `wire_api = "chat"` 改为 `"responses"`。备份保留原文，可能含密钥。
- `startUI(options)` 在 `127.0.0.1` 启动项目管理页，`--no-open` 可跳过自动打开浏览器。

## 依赖关系

`src/index.js` 无参数时在交互式终端打开菜单，其余管理命令通过 `commands/index.js` 导出。各命令在调用时加载，查看帮助和版本不会创建账号文件。终端与 Web UI 共用 `ConfigManager.setProjectAccount`，由 `src/config/switch-transaction.js` 处理切换期间捕获的写入异常。目录查找从当前位置向上进行，到最近的 Git 根目录为止。没有 AIS 配置和 Git 根目录时，使用当前目录。`src/config/validate.js` 校验账号和地址，`helpers.js` 负责显示遮罩。

## 迁移状态

✅ **重构已完成！** (2025-10-24)

- [x] helpers.js - 辅助函数模块
- [x] account.js - 账号管理模块
- [x] model.js - 模型组管理模块
- [x] utility.js - 工具类模块
- [x] index.js - 统一导出
- [x] 更新 src/index.js 引用 (已兼容)
- [x] 测试所有命令功能
- [x] 备份原文件 (src/commands.js → src/commands.js.bak)

## 优势

1. **模块化** - 每个文件职责单一，代码清晰
2. **可维护** - 修改某个功能只需关注对应模块
3. **可测试** - 独立模块易于编写单元测试
4. **可扩展** - 新增功能只需添加新模块或扩展现有模块

## 使用方式

```javascript
// 旧方式 (src/commands.js)
const { addAccount, listAccounts } = require('./commands');

// 新方式 (src/commands/index.js)
const { addAccount, listAccounts } = require('./commands');
// 或
const commands = require('./commands');
commands.addAccount();
```

接口保持不变，只是内部实现变成模块化。
