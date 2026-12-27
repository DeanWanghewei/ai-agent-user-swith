# CLAUDE.md

本文件为 Claude Code (claude.ai/code) 在此仓库中工作时提供指导。

## 项目概述

AI Account Switch (ais) 是一个跨平台的命令行工具，用于在项目级别管理和切换不同的 AI 服务账号。同一项目可分别绑定 Codex CLI、Claude Code、Gemini、Qwen、OpenCode 等工具。CCR 与 Other 共用 Claude Code 的绑定。CLI 和 Web UI 使用同一套切换逻辑。

## 开发命令

### 测试
```bash
# 运行单元测试 (node --test, Node >= 18)
npm test

# 可选集成测试。需已安装 codex 和 claude，额外检测 gemini、qwen、opencode、kilo，使用临时目录和本地模拟接口
npm run test:native

# 运行单个测试文件
node tests/presets.test.js

# 全局链接以便手动测试 CLI
npm link
```

### 安装
```bash
# 安装依赖
npm install

# 开发时全局链接
npm link
```

### 常用操作

在项目目录中运行 `ais` 可打开菜单。日常流程如下。

```bash
ais add work-codex -t codex --use
ais add work-cc -t cc --use
ais use -t cc
ais status --json
ais current codex
ais doctor
ais codex
ais cc
```

`ais ui --no-open` 在 `127.0.0.1` 启动管理界面。`ais add` 支持 `--base-url`、`--model`、`--auth-mode`（仅 CC）和 `--advanced`。脚本用 `--key-stdin` 从管道读取单行密钥，必须指定名称和类型，已有账号不会被覆盖。

## 架构设计

### 核心组件

**ConfigManager (`src/config.js`)**
- 中央配置管理类
- 处理全局配置 (`~/.ai-account-switch/config.json`) 和项目配置 (`.ais-project-config`)
- 实现智能目录检测（类似 git 向上搜索）
- 管理账号 ID、MCP 服务器和模型组
- `projectRoot()` 定位配置目标，`findProjectRoot()` 仅返回已经初始化的目录
- `getProjectStatus()` 返回 `projectRoot`、各工具的 `activeAccounts` 和最近的 `activeAccount`。`src/config/binding.js` 统一核对状态和启动条件，仅在配置不一致时返回 `staleAccounts`
- `getProjectAccount(tool)` 按工具读取绑定，省略参数时查询最近选择的账号
- `setProjectAccount(name)` 通过 `src/config/switch-transaction.js` 保护本次修改，生成成功后保存项目绑定、`accountIds` 和 Claude 自定义变量摘要 `managedEnv`
- `src/config/storage.js` 提供严格的 JSON 读取和原子写入。读取失败时不可将损坏配置视为空文件

**命令模块 (`src/commands/`)**
- 模块化命令结构，单一职责
- `add.js` - 账号新建、预设、交互式输入与管道输入
- `account.js` - 账号列表、切换、状态、详情、删除和导出
- `launch.js` - 校验绑定并启动 `ais codex` 和 `ais cc`（别名 `ais claude`），保留原生参数和退出码
- `model.js` - Claude 账号的模型组管理（含 `ais model refresh`：实时解析最新模型并 diff 确认后应用）
- `mcp.js` - MCP (Model Context Protocol) 服务器管理
- `env.js` - 环境变量管理（列表、添加、设置、删除、显示、清空、编辑）
- `utility.js` - 诊断和辅助命令（doctor、paths）
- `helpers.js` - 密钥和敏感环境变量的显示遮罩，账号校验在 `src/config/validate.js`
- `index.js` - 统一导出接口

**Provider 预设与模型自动更新（`src/presets.js` / `src/registry.js` / `src/model-discovery.js`）**
- `presets.js` - 内置 Claude 协议预设（GLM/MiniMax/Qwen/Kimi），模型名用 `$latest`/`$haiku` 占位符；`getPresets()` 返回物化后的具体模型名
- `registry.js` - 远程预设 registry 客户端：拉取仓库根目录 `presets.registry.json`（GitHub raw 主源，国内回退 jsDelivr npm 镜像；注意 jsDelivr /gh/ 端点已不支持分支名），缓存到 `~/.ai-account-switch/presets.cache.json`（24h TTL + 失败退避）。**硬性要求：网络不可达时静默回退缓存/内置数据，绝不阻塞或报错**
- `model-discovery.js` - 用账号 API Key 实时拉取提供商 `/v1/models`，按旗舰挑选规则（版本号降序 + 正则过滤）解析占位符；失败回退 `discovery.fallback` 静态值
- 新模型发布（如 GLM-5.3）的维护方式：有 discovery 的提供商通常**零改动**（客户端实时解析）；仅需同步更新 `presets.registry.json` 的 fallback 值并提交到 main，用户 24h 内自动生效，无需发 npm 包

**Web UI 服务器 (`src/ui-server.js`)**
- 仅监听 `127.0.0.1`，账号页的 CSS 和 JS 存放在 `src/ui/`
- 提供账号管理的单页应用
- 账号、MCP 和环境变量操作的 REST API 端点
- 使用随机高位端口（49152-65535）避免冲突
- 支持双语界面（中文/英文）

**CLI 入口点 (`src/index.js`)**
- 基于 Commander.js 的 CLI 界面
- 定义所有命令和子命令
- 双语帮助文本（中文/英文）

### 生成的配置文件

**扩展 Agent (`src/agents/`)**
- `ais agents [--installed] [--json]` 从 `src/config/tools.js` 的工具表和 PATH 获取结果。
- 新工具在 `src/agents/index.js` 注册，`publicAgents()` 为 Web 提供元数据。`accountTool()` 必须返回独立绑定，只有 CCR、Other 与 Claude 共用。
- 由 `prepareLaunch` 按工具构建子进程环境，凭据不进入命令行参数或项目文件。只使用内置命令与变量，禁止将导入账号中的命令或环境直接传给子进程。
- 测试见 `tests/agents.test.js` 与可选的 `tests/native-agents.js`。

**Claude Code 集成**
- `.claude/settings.local.json` - 项目级 Claude 配置
- `authMode: "apiKey"` 写入 `ANTHROPIC_API_KEY`，`token` 写入 `ANTHROPIC_AUTH_TOKEN`，未选中的变量显式置空，避免继承用户级旧凭据。`ais cc` 独占 `--settings` 传入私有临时配置文件，退出时清理
- CLI 新建时无自定义地址默认 `apiKey`，有地址默认 `token`。旧账号无 `authMode` 时沿用 `token`
- 切换时清理旧地址、旧模型和上个账号未被手动改动的自定义变量，保留权限和 MCP 设置
- 包含账号配置中的自定义环境变量
- 自动添加到 `.gitignore`

**Codex 集成**
- Codex CLI 0.134.0 起使用 `$CODEX_HOME/<name>.config.toml`，默认目录 `~/.codex`
- `.codex-profile` 记录由项目路径派生的 profile 名称
- `wire_api = "responses"`，`env_key` 指向运行时注入密钥的变量，默认 `AIS_USER_API_KEY`
- 普通切换和启动不改全局 `config.toml` 与 `auth.json`，不在 profile 内保存密钥

**CCR (Claude Code Router) 集成**
- `~/.claude-code-router/config.json` - CCR 配置
- 更新 Providers 和 Router 部分
- 配置更改后自动重启 CCR router
- 路由到本地 CCR 端点（默认端口 3456）

**Droids 集成**
- `.droids/config.json` - 项目级 Droids 配置
- 简单的模型配置结构

**MCP 集成**
- 在 `~/.ai-account-switch/config.json` 中全局管理
- 项目级启用状态在项目配置中跟踪
- 用 `ais mcp sync` 同步 `.mcp.json`，账号切换保留现有配置
- 支持 stdio、sse 和 http 服务器类型
- 支持三种作用范围（scope）：
  - `local`（默认）：仅当前项目可用，配置存储在全局，启用状态在项目配置中
  - `project`：与项目成员共享，配置存储在项目配置的 `projectMcpServers` 中
  - `user`：当前用户所有项目可用，配置存储在全局，自动在所有项目中启用

**环境变量管理 (env)**
- 项目级别：存储在 `.claude/settings.local.json` 的 `env` 属性中
- 用户级别：存储在 `~/.claude/settings.json` 的 `env` 属性中（跨平台兼容）
- 支持的命令：
  - `ais env list` - 列出所有环境变量（项目和用户级别）
  - `ais env add` - 交互式添加环境变量
  - `ais env set <key> <value>` - 直接设置环境变量
  - `ais env remove` / `ais env rm` - 交互式删除环境变量
  - `ais env unset <key>` - 直接删除环境变量
  - `ais env show <key>` - 显示特定环境变量的值
  - `ais env clear` - 清空所有环境变量
  - `ais env edit` - 交互式编辑环境变量
- 配置合并：更新环境变量时保留其他配置设置（permissions、statusLine、enabledPlugins）
- Web UI 支持：提供环境变量的可视化管理和编辑

### 账号类型及其行为

**Claude**
- 标准 Anthropic API 集成
- 支持包含多个模型配置的复杂模型组
- 环境变量传递给 Claude Code

**Codex**
- `CodexGenerator.describe(account)` 计算预期的 profile 名、路径、环境变量名和 TOML 内容
- `generate(account)` 仅替换 AIS 管理的文件。启动前检查路径、引用和内容与当前账号一致
- `ais codex` 自动设置 `--profile`，不可重复指定 `-p` 或 `--profile`

**CCR (Claude Code Router)**
- 同时更新 Provider 和 Router 配置
- 需要三种模型类型：default、background、think
- 在 Provider 配置中自动去重模型
- 通过 `ccr restart` 自动重启 CCR router

**Droids**
- 简单的配置结构
- 可选的模型规格
- 项目级 `.droids/config.json`

### 关键设计模式

**智能目录检测**
- 从当前目录向上查找最近的 `.ais-project-config`，不跨越最近的 Git 根目录
- Git 仓库首次使用时落在仓库根目录。没有项目配置也没有 Git 根目录时，回退到当前目录
- 旧文件里只有 `activeAccount` 时按账号类型推断所属工具，下次成功切换时写入 `activeAccounts`

**账号 ID 系统**
- 自动递增的数字 ID（从 1 开始）
- 允许通过 `ais use 1` 快速切换而不是完整名称
- 向后兼容现有账号
- 首次运行时在迁移期间分配 ID

**模型组**
- `ais model` 默认使用 `getProjectAccount('Claude')`，即使最近切换的是 Codex
- 每个 Claude 账号可以有多个模型组
- 活动模型组决定使用哪些模型
- 切换模型组会自动更新 Claude 配置
- 支持 DEFAULT_MODEL 作为未指定模型的回退

**MCP 服务器管理**
- 全局服务器定义，项目级启用
- 与 `.mcp.json` 双向同步（导入/导出）
- 通过 spawn/HTTP 请求进行连接测试
- 三种服务器类型，不同的配置模式
- 支持三种作用范围（scope）：
  - `local`：仅当前项目可用，服务器定义在全局配置，启用状态在项目配置中
  - `project`：与项目成员共享，服务器定义存储在项目配置的 `projectMcpServers` 中
  - `user`：当前用户所有项目可用，服务器定义在全局配置，自动在所有项目中启用

**配置隔离**
- 全局账号存储在用户主目录
- `.ais-project-config` 中的账号绑定仅保存名称，项目级 MCP 设置仍可能包含敏感值
- Claude Code 和 Droids 的本地配置、全局账号文件以及导出 JSON 可能包含明文密钥
- 自动更新 `.gitignore` 以保护敏感文件
- 通过 `os.homedir()` 和 `path.join()` 处理跨平台路径

## 重要实现细节

### Codex 协议与认证

新旧账号统一使用 Responses API。旧 `chat` 和 `env` 字段只用于兼容历史账号。`ais codex` 向子进程提供密钥。配置生成、状态和诊断输出均不得包含密钥原文。只支持 Chat Completions 的服务不能直接接入。

### URL 规范化（Codex）
工具智能处理 API URL：
- 仅域名的 URL（如 `https://api.example.com`）→ 自动添加 `/v1`
- 带路径的 URL（如 `https://api.example.com/v2`）→ 保持原样
- 官方 API 未填地址时使用 `https://api.openai.com/v1`

### CCR Router 集成
使用 CCR 账号时：
1. 使用 Provider 和 Router 配置更新 `~/.claude-code-router/config.json`
2. 从配置中动态读取 CCR 端口（默认 3456）
3. 生成指向 `http://127.0.0.1:{port}` 的 `.claude/settings.local.json`
4. 尝试通过 `ccr restart` 命令重启 CCR
5. 如果未找到 CCR CLI，提供清晰的后续步骤

### Doctor 命令

`ais doctor` 默认只检查本地的项目绑定、生成文件、CLI 版本以及旧版 Codex 配置，不发送模型请求。`ais doctor --fix` 先备份全局 `config.toml`，再将可识别的旧版 AIS provider 的 `wire_api = "chat"` 改为 `"responses"`。不得改动手写 provider、登录和其他配置。原文件和备份都可能含明文凭据，需提示用户审查清理。

### Web UI 架构

`src/ui-server.js` 提供页面和同源 API。`GET /api/project` 读取当前目录的绑定，`POST /api/accounts/<name>/use` 使用同一配置管理器切换。账号页支持重新应用。默认自动打开浏览器，`--no-open` 可关闭该行为。

### 环境变量管理实现细节
**跨平台路径处理**
- 使用 `ConfigManager.getClaudeUserConfigPath()` 方法获取用户配置文件路径
- 优先级顺序：`~/.claude/settings.json` > 平台特定路径 > `~/.claude.json`（遗留）
- Windows 支持：`%APPDATA%\claude\settings.json`
- macOS/Linux 支持：`~/.config/claude/settings.json`

**配置合并策略**
- 读取现有配置文件，保留非 `env` 属性设置
- 仅更新 `env` 属性，不覆盖 `permissions`、`statusLine`、`enabledPlugins` 等
- 确保 `env` 属性存在，避免 `undefined` 错误

**命令模式**
- 交互式命令（add、remove、edit）：使用 Inquirer.js 提供友好的用户界面
- 非交互式命令（set、unset、show）：适合脚本和自动化
- 支持通过 `--level` 选项指定项目或用户级别

**安全性考虑**
- 显示环境变量时自动屏蔽包含 `KEY` 或 `TOKEN` 的变量值
- 支持在 Web UI 中安全地编辑敏感变量

## 测试注意事项

测试或修改时：
- 测试跨平台行为（macOS、Linux、Windows）
- 验证 `.gitignore` 更新正常工作
- 从各种子目录测试目录检测
- 确保账号 ID 迁移适用于现有配置
- 测试所有账号类型（Claude、Codex、CCR、Droids）
- 验证 MCP 服务器连接测试
- 在不同浏览器中测试 Web UI
- 测试环境变量命令的跨平台路径解析
- 验证环境变量配置合并不会丢失其他设置
- 测试环境变量在项目和用户级别的正确隔离

## 常见陷阱

**Codex Profile 兼容**
- 禁止在普通切换时编辑全局 `config.toml` 或写入 `auth.json`
- 测试使用临时 `HOME`、`USERPROFILE` 和 `CODEX_HOME`，包含同名目录、空格及非 ASCII 路径
- 校验未显式指定 `--fix` 时不改旧配置。修复前应生成原文备份，手写 provider 保持原样

**CCR Router 重启**
- CCR CLI 必须已安装并在 PATH 中
- 优雅处理未找到 `ccr` 命令的情况
- 提供手动重启的清晰说明

**路径处理**
- 始终使用 `path.join()` 以实现跨平台兼容性
- 使用 `os.homedir()` 而不是 `~` 扩展
- 正确处理路径中的空格

**配置合并**
- 更新配置时，保留现有的非 AIS 设置
- 不要覆盖用户的自定义权限或其他设置
- 仅更新 AIS 管理的特定部分

**环境变量配置处理**
- 读取配置时确保 `env` 属性存在，避免 `undefined` 错误
- 写入配置时必须先读取现有配置，只合并 `env` 属性
- 使用跨平台兼容的路径方法 `ConfigManager.getClaudeUserConfigPath()`
- 不同操作系统的用户配置文件路径可能不同（Windows 使用 APPDATA，macOS/Linux 使用 .config）

**终端颜色使用规范**
⚠️ **重要：所有 CLI 输出必须严格遵守以下颜色规范**

| 颜色 | 用途 | 示例 |
|------|------|------|
| `chalk.green` | ✅ 成功操作、可用状态、完成标记 | `console.log(chalk.green('✓ Account added successfully!'))` |
| `chalk.red` | ❌ 错误、失败、不可用状态 | `console.error(chalk.red('✗ Error:'), error.message)` |
| `chalk.yellow` | ⚠️ 警告、取消操作、未配置、信息提示 | `console.log(chalk.yellow('⚠ No account set'))` |
| `chalk.cyan` | 📋 **标签**（如 "Path:", "Config:", "Level:"）、信息标题、变量名 | `` `${chalk.cyan('Path:')} ${path}` `` |
| `chalk.yellow` | **变量值** | `` `${chalk.cyan(key)} = ${chalk.yellow(value)}` `` |
| `chalk.gray` | 辅助信息、次要内容、bullet 点 | `console.log(chalk.gray('  • Server name'))` |
| `chalk.bold` | 🔍 标题、章节标题 | `console.log(chalk.bold('COMMANDS:'))` |
| `chalk.green.bold` | 活动状态标记 | `console.log(chalk.green.bold('● Active'))` |

**格式规范：**
- **标签格式**：`` `${chalk.cyan('Label:')} value` ``（标签用 cyan，值用默认颜色）
- **错误格式**：`console.error(chalk.red('✗ Error:'), error.message)`
- **成功格式**：`console.log(chalk.green('✓ Success message'))`
- **警告格式**：`console.log(chalk.yellow('⚠ Warning message'))`
- **标题格式**：`console.log(chalk.bold('Section Title:'))`

**反面示例（禁止使用）：**
```javascript
// ❌ 错误：标签不应该用 gray
console.log(chalk.gray(`  Config: ${configPath}`));

// ❌ 错误：标签不应该用 bold
console.log(chalk.bold('Level:'), 'Project');

// ❌ 错误：不应该整行用一种颜色
console.log(chalk.cyan(`  Config file: ${configPath}`));
```

**正确示例：**
```javascript
// ✅ 正确：标签用 cyan，值用默认颜色
console.log(`  ${chalk.cyan('Config:')} ${configPath}`);

// ✅ 正确：标题用 cyan
console.log(chalk.cyan(`\n📋 Environment Variables\n`));

// ✅ 正确：变量名用 cyan，值用 yellow
console.log(`  ${chalk.gray('•')} ${chalk.cyan(key)} = ${chalk.yellow(value)}`);
```

## 文件命名约定

- 全局配置：`~/.ai-account-switch/config.json`
- 项目配置：`.ais-project-config`
- Claude 配置：`.claude/settings.local.json`
- Claude 用户配置：`~/.claude/settings.json`（跨平台：Windows `%APPDATA%\claude\settings.json`，macOS/Linux `~/.config/claude/settings.json`）
- Codex profile：`.codex-profile`
- Codex 独立配置：`$CODEX_HOME/<name>.config.toml`，`CODEX_HOME` 默认为 `~/.codex`
- CCR 配置：`~/.claude-code-router/config.json`
- Droids 配置：`.droids/config.json`
