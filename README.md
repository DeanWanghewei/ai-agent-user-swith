# AI Account Switch (ais)

简体中文 | [English](README_EN.md)

在同一个项目中为 **Codex、Claude Code、Gemini、Qwen、OpenCode 等工具**分别选择账号。运行 `ais agents --installed` 发现本机可用的工具，或用 `ais ui` 从网页管理。

## 特性

- **跨平台支持**：在 macOS、Linux 和 Windows 上无缝运行
- **多账户管理**：存储和管理多个 AI 服务账户
- **项目级配置**：`ais status` 显示每个工具的账号和项目路径
- **智能目录检测**：在项目的任何子目录中都能工作（类似 git）
- **Claude Code 集成**：支持 API Key 和 Bearer Token，保留项目权限及其他设置
- **Codex CLI 集成**：使用独立的 Responses 配置文件，保留全局登录状态
- **Web UI 管理界面**：
  - 🎨 现代化单页面应用,支持深色/浅色主题
  - 🌍 中英文双语支持,一键切换
  - ⚙️ 可视化管理账号:增删改查一目了然
  - 📤 导入/导出功能:批量管理账号配置
  - 🔍 实时搜索过滤账号
  - 💾 自定义环境变量配置
  - 🎯 主题自动跟随系统设置
- **MCP Web UI 管理**：完整的 MCP (Model Context Protocol) 服务器管理
  - 🖥️ 直观的界面添加、编辑、删除 MCP 服务器
  - 🔌 支持 stdio、sse、http 三种服务器类型
  - 🧪 测试 MCP 服务器连接
  - ⚡ 一键启用/禁用项目级服务器
  - 🔍 搜索和筛选功能
  - 🌐 完整的中英文支持
- **安全存储**:账户凭证仅存储在本地
- **交互式命令行**：所有操作都有易用的交互式提示
- **多种账户类型**：支持 Claude、Codex、CCR (Claude Code Router)、Droids 和其他 AI 服务

## 安装

### npm 安装（推荐）

```bash
npm install -g ai-account-switch
```

安装后，`ais` 命令将在全局可用。

**故障排除**：如果安装后提示"命令未找到"：

```bash
# 查看 npm 全局 bin 路径
npm config get prefix

# 添加到 PATH (Linux/macOS)
export PATH="$PATH:$(npm config get prefix)/bin"

# Windows 上，添加到系统 PATH：%APPDATA%\npm
```

### 从源码安装

```bash
# 克隆仓库
git clone https://github.com/DeanWanghewei/ai-agent-user-swith.git
cd ai-agent-user-swith

# 安装依赖
npm install

# 全局链接 CLI 工具
npm link
```

## 使用方法

### 快速开始

先安装要用的 CLI，确认 `codex --version` 或 `claude --version` 可用。Codex 要求 0.134.0 或更高版本。AIS 管理 API 密钥和服务地址，已有的 ChatGPT 或 Claude 订阅登录仍由原生工具管理。

在项目目录运行 `ais` 打开菜单，或直接运行 `ais codex`、`ais cc`。交互终端首次启动时会引导你选择或添加对应账号。

#### 选择工具

先用 `ais agents` 查看支持列表。`ais agents --installed` 只查找 PATH 中的程序，不运行外部命令。下面的工具名同时用于 `ais add -t`、`ais use -t`、`ais current` 和 `ais <工具名>`。

```bash
ais agents --installed
ais add research -t gemini --use
ais gemini -p "概括项目结构"
ais add review -t opencode --model my-model --base-url https://gateway.example.com/v1 --use
ais opencode run "检查最近的修改"
```

| Agent 与原生文档 | 工具名 | 账号配置 |
|---|---|---|
| [Codex CLI](https://developers.openai.com/codex/config-advanced/#profiles) | `codex` | Responses API，需 Codex CLI ≥ 0.134.0 |
| [Claude Code](https://code.claude.com/docs/en/authentication) | `cc` | Anthropic API Key 或 Bearer Token |
| [Gemini CLI](https://geminicli.com/docs/reference/configuration/) | `gemini` | Gemini API Key，支持自定义地址与模型 |
| [Qwen Code](https://qwenlm.github.io/qwen-code-docs/en/users/configuration/auth/) | `qwen` | 默认国内百炼，可改用兼容网关 |
| [OpenCode](https://opencode.ai/docs/providers/) | `opencode` | Chat Completions，必填模型 ID |
| [Kilo CLI](https://kilo.ai/docs/code-with-ai/platforms/cli) | `kilo` | Chat Completions，必填模型 ID |
| [Kimi Code CLI](https://www.kimi.com/code/docs/en/kimi-code-cli/configuration/env-vars) | `kimi` | 支持 `KIMI_MODEL_*` 的版本，默认 `kimi-for-coding` |
| [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli) | `copilot` | 带 Copilot Requests 权限的 GitHub 细粒度令牌 |
| [Cursor CLI](https://cursor.com/changelog/cli-jan-08-2026) | `cursor` | Cursor API Key，调用 `cursor-agent` |
| [Amp CLI](https://ampcode.com/docs/cli) | `amp` | Amp 访问令牌 |
| [Factory Droid](https://github.com/Factory-AI/droid-action) | `factory` | Factory API Key，调用 `droid` |
| [Continue CLI](https://docs.continue.dev/cli/quickstart) | `cn` | Continue Hub 令牌，沿用原生模型配置 |
| [Mistral Vibe](https://docs.mistral.ai/vibe/code/cli/api-keys-profiles) | `vibe` | Mistral API Key，可指定原生模型别名 |
| [Aider](https://aider.chat/docs/llms/openai-compat.html) | `aider` | OpenAI 兼容接口，必填模型 ID |
| [Goose](https://github.com/aaif-goose/goose/blob/main/documentation/docs/getting-started/providers.md) | `goose` | OpenAI 提供商，必填模型 ID |
| [Qoder CLI](https://docs.qoder.com/cli/authentication) | `qoder` | Qoder 个人访问令牌 |
| [CodeBuddy Code](https://www.codebuddy.cn/docs/cli/iam) | `codebuddy` | 中国版 API Key |

**生效范围**　新增工具只在通过 `ais <工具名>` 启动时注入账号。`ais use` 记录项目选择，编辑后下次启动读取新值，无需改写各工具的全局登录或在项目保存新密钥。直接运行原程序仍按它自己的配置工作。AIS 账号库仍在用户目录明文保存密钥，导出文件也含密钥。旧版 `droids` 继续生成 `.droids/config.json`，Factory 官方密钥请用 `-t factory`。

**复用已有网关**　Codex、Qwen、OpenCode、Kilo、Aider、Goose 之间可以用 `--from` 复制原地址和密钥，模型可另选。复制出的账号独立保存，后续修改互不影响。命令不会覆盖同名账号，也不能同时指定新地址。请确认网关支持目标工具的接口，Codex 使用 Responses，其余使用 Chat Completions。

```bash
ais add review-kilo -t kilo --from review --use
ais add review-codex -t codex --from review --model my-responses-model
```

**兼容性说明**

- Gemini CLI 0.73.0 支持本次启动指定 API Key 认证。较早版本或组织策略可能影响结果。Gemini 地址支持 HTTPS 或本机 HTTP。
- Qwen Code 使用 `--bare` 防止同名模型覆盖密钥与地址，也会跳过已有偏好、扩展和 MCP 自动加载。默认模型为 `qwen3-coder-plus`。国际站需填写对应的服务地址。
- OpenCode 1.19.6 和 Kilo CLI 7.11.3 已通过本地模拟服务测试。AIS 为会话指定提供商和模型。调试配置、连接远程服务器以及自行指定 `-m` 时请直接使用原生 CLI。
- Copilot 的 BYOK 文件和 CodeBuddy 的 `apiKeyHelper` 或 `models.json` 可能影响实际路由。CLI 令牌切换不会切换 IDE 或浏览器登录。

#### 第一次绑定

按需添加一个或两个账号，按提示输入对应的 API Key。`--use` 会在添加后立即绑定到项目。

```bash
ais add work-codex -t codex --use
ais add work-cc -t cc --use
ais status
```

```bash
ais codex              # 启动 Codex CLI
ais cc                 # 启动 Claude Code
```

#### 切换已有账号

```bash
ais ls -t codex        # 只列出 Codex 账号
ais use -t cc          # 从列表选择 Claude Code 账号
ais use work-codex     # 也可以传 ais ls 中的数字 ID
ais current cc         # 查看 Claude Code 绑定
ais current codex      # 查看 Codex 绑定
ais status --json      # 供脚本读取
```

`-t` 是 `--type` 的简写。再次运行 `ais use` 可以重新生成配置。切换后请新开会话，已运行的进程不会自动更新。`ais model` 默认管理项目绑定的 Claude Code 账号，不受最近一次 Codex 切换影响。

**修改后如何确认已生效**　`ais status` 会核对项目文件。看到「待重新应用」时，执行该行的 `ais use <ID>`，或在网页点击「重新应用」。只改备注无需重新应用。Codex 密钥由启动器在每次启动时读取，单独更换密钥也无需重新生成 profile。

脚本可读取 `ais status --json`。`activeAccounts` 表示已选账号，有差异时才会出现 `staleAccounts`，例如 `{"Claude":"team"}`。`ais current cc` 只输出已选名称。直接在终端运行 `ais cc` 或 `ais codex` 时，配置不匹配会先询问是否重新应用，默认取消。带参数或通过管道运行时会以非零状态退出，保留原文件。

#### 自定义地址与脚本

```bash
# 替换为服务商给出的地址和模型名
ais add relay -t cc --base-url https://gateway.example.com --auth-mode token --model my-model --use

# Bash / zsh，密钥已由环境或密钥管理器提供
printf '%s\n' "$OPENAI_API_KEY" | ais add ci-codex -t codex --key-stdin --use
```

`--key-stdin` 从管道读取一行密钥，须指定名称和类型，同名账号不会被覆盖。交互模式下用 `--advanced` 填写邮箱、描述、自定义环境变量和 Claude 模型组。用 `ais add --help` 查看全部参数。

#### 用 Web UI 切换

运行 `ais ui`，核对页面中的项目目录，再选择账号。点击卡片上的 `#ID` 可复制切换命令。编辑时可选择仅保存，或保存并应用到当前项目。导入 JSON 会先预览，默认跳过同名账号。删除账号后，已生成的项目文件仍可能含有旧密钥。

「测连接」只向服务地址发送不带密钥的 `HEAD` 请求。服务返回 401 也代表地址可达，密钥和模型权限需通过实际会话确认。

服务器仅监听 `127.0.0.1` 的随机端口。`ais ui --no-open` 只打印访问地址。关闭网页后服务仍在运行，回到终端按 `Ctrl+C` 停止。

### 命令概览

| 命令 | 别名 | 描述 |
|------|------|------|
| `ais` | - | 在交互式终端打开菜单 |
| `ais agents [--installed] [--json]` | `tools` | 列出内置工具和安装情况 |
| `ais <工具名> [args...]` | - | 使用项目账号启动对应 CLI |
| `ais add [name] [-t tool] [--use]` | - | 添加账号，`--use` 同时应用到当前项目 |
| `ais list [-t tool]` | `ls` | 按工具筛选账号，查看 ID |
| `ais use [name-or-id] [-t tool]` | - | 按名称或 ID 切换，也可从列表选择 |
| `ais status [--json]` | - | 查看项目路径和各工具绑定，支持脚本读取 |
| `ais info [tool]` | - | 查看指定工具或最近切换的账号详情 |
| `ais current [tool]` | - | 只输出账号名，省略工具时返回最近切换的账号 |
| `ais codex [args...]` | - | 使用项目账号启动 Codex CLI，转发原生参数 |
| `ais cc [args...]` | `ais claude` | 使用项目账号启动 Claude Code，转发原生参数 |
| `ais remove [name-or-id]` | `rm` | 通过名称或ID删除账户 |
| `ais model list` | `ls` | 列出当前项目 Claude Code 账号的模型组 |
| `ais model add [name]` | - | 添加新的模型组 |
| `ais model use <name>` | - | 切换到不同的模型组 |
| `ais model remove [name]` | `rm` | 删除模型组 |
| `ais model show [name]` | - | 显示模型组配置 |
| `ais model refresh [name]` | - | 刷新预设账号的模型组 |
| `ais mcp add [name]` | - | 添加新的 MCP 服务器 |
| `ais mcp list` | `ls` | 列出所有 MCP 服务器 |
| `ais mcp show [name]` | - | 显示 MCP 服务器详情 |
| `ais mcp update [name]` | - | 更新 MCP 服务器配置 |
| `ais mcp remove [name]` | `rm` | 删除 MCP 服务器 |
| `ais mcp enable [name]` | - | 为当前项目启用 MCP 服务器 |
| `ais mcp disable [name]` | - | 为当前项目禁用 MCP 服务器 |
| `ais mcp enabled` | - | 显示已启用的 MCP 服务器 |
| `ais mcp sync` | - | 同步 MCP 配置到 Claude Code |
| `ais ui [--no-open]` | - | 在本机启动 Web UI，支持不自动打开浏览器 |
| `ais paths` | - | 显示配置文件路径 |
| `ais doctor [--fix]` | - | 默认只做本地检查，`--fix` 可修复旧版 AIS 的 Codex 协议设置 |
| `ais export <name-or-id>` | - | 通过名称或ID导出账户为 JSON 格式 |
| `ais help` | - | 显示帮助信息 |
| `ais --version` | - | 显示版本号 |

### 预设 Provider (Preset Providers)

运行 `ais add` 可以选择内置的 **Claude 协议（Anthropic 兼容）预设**。先核对 Base URL，再输入 API Key 并选择模型组。

| Provider | Base URL | 推荐模型(自动获取最新) |
|---|---|---|
| GLM 智谱 | `https://open.bigmodel.cn/api/anthropic` | 如 `glm-5.3` |
| MiniMax | `https://api.minimax.io/anthropic` | 如 `MiniMax-M2.7` |
| 通义千问 Qwen | `https://dashscope.aliyuncs.com/apps/anthropic` | 如 `qwen3-coder-plus` |
| Kimi (Moonshot) | `https://api.moonshot.ai/anthropic` | 如 `kimi-k3` |

```bash
ais add
# 选择提供商 → GLM 智谱(或 MiniMax / 通义千问 / Kimi / 自定义)
# 确认或修改 Base URL → 填写 API Key → 选择活动模型组
```

- **Provider 级环境变量**(所有预设统一):`CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS=1`
- **模型组级参数**(随活动模型组):如 GLM 的 `CLAUDE_CODE_AUTO_COMPACT_WINDOW=1000000`、`ENABLE_TOOL_SEARCH=0`
- 每个预设含 `latest`(全最新)与 `balanced`(haiku 用更便宜的模型)两个模型组,默认 active = `latest`
- 预设只是起点 —— 所有字段(含模型组、特殊参数)均可修改,也可继续用 `ais model add` 新增自定义模型组
- **Web UI** 同样支持:添加账号弹窗顶部的「提供商 Provider」下拉

> 环境变量分层:provider 级写入账号 `customEnv`;模型组级写入模型组配置(`GROUP_ENV_KEYS`),生成器**保留式**处理(只覆盖模型组定义的键,绝不删除用户手动设置的值)。
>
> 升级迁移:首次运行新版本时(交互式终端)会一次性提示是否为旧 Claude 账号补充推荐配置,非破坏、默认不改、仅在 TTY 下触发。

#### 模型自动更新(无需升级工具)

新模型发布(如 GLM-5.3)**不需要等本工具发版**,两层机制自动跟进:

1. **实时发现**。添加预设或运行 `ais model refresh` 时，AIS 可用密钥查询匹配提供商的同源模型列表，禁止跟随重定向。新增时修改预设地址或传入 `--model` 会跳过查询。查询失败或提供商没有此接口时使用推荐值。
2. **远程 registry**:预设推荐值来自仓库根目录的 [`presets.registry.json`](./presets.registry.json)(本地缓存 24 小时;GitHub raw 优先,国内网络自动回退 jsDelivr npm 镜像)。维护者更新这一个 JSON 提交到 main 即可,所有用户一天内自动拿到

**网络不可达时静默回退**到本地缓存 / 包内置推荐值,不弹错、不阻塞 —— 你随时可以手动改模型组(`ais model add` / Web UI)。

已有账号升级到最新模型:

```bash
ais model refresh           # 当前项目的 Claude Code 账号，预览变更后确认应用
ais model refresh <账号名>   # 指定账号
ais model refresh --yes     # 跳过确认(脚本场景)
```

高级:环境变量 `AIS_PRESETS_REGISTRY_URL` 可自定义 registry 地址(逗号分隔多个,便于内网镜像),设为 `off` 可关闭远程 registry 更新。提供商的模型发现请求独立运行。

### 高级用法

#### 显示配置路径

查看配置文件的存储位置：

```bash
ais paths
```

#### 诊断配置问题

用 `ais status` 确认项目和账号，再运行 `ais doctor` 检查本地配置和 CLI 版本。诊断不会向模型服务发送测试请求，也无法确认余额、密钥有效性或服务端模型权限。

#### 导出账户配置

导出的 JSON 可以直接导入 Web UI，其中包含明文密钥。请只在可信位置保存。

```bash
ais export my-claude-account
```

## 配置

### 全局配置

所有账户都存储在用户主目录的全局配置中：

- **macOS/Linux**: `~/.ai-account-switch/config.json`
- **Windows**: `%USERPROFILE%\.ai-account-switch\config.json`

### 项目配置

AIS 从当前目录向上查找 `.ais-project-config`，遇到最近的 Git 根目录就停止。首次在 Git 子目录使用时，配置写到仓库根目录。两者都没有时使用当前目录。`ais status` 可确认实际位置。

`.ais-project-config` 的 `activeAccounts` 为每个工具分别记录账号名。`activeAccount` 保留最近一次选择，旧版配置在下次切换时自动补齐。CCR 和 Other 与 Claude Code 共用一份项目配置。Codex 和 Droids 各自独立。

切换时，AIS 也会记录各工具的账号 ID，避免删除后重建的同名账号自动接管项目。它以摘要记录已应用的自定义变量，重新应用时只清理已移除且未被手工修改的变量。旧版项目在下一次成功切换后开始记录这些信息。

如果切换过程中写入失败，AIS 会尝试恢复本次已改动的文件和权限。外部程序刚修改的文件会保留，并提示检查路径。此机制只处理进程捕获到的错误，无法应对强制结束或断电。

### Claude Code 集成

```bash
ais add direct -t cc --auth-mode apiKey --use
ais cc
```

| 认证方式 | Claude Code 变量 | 使用场景 |
|---|---|---|
| `--auth-mode apiKey` | `ANTHROPIC_API_KEY` | Anthropic 官方 API，或要求 `X-Api-Key` 的网关 |
| `--auth-mode token` | `ANTHROPIC_AUTH_TOKEN` | 使用 `Authorization: Bearer` 的代理 |

新建 Claude Code 账号时，留空或填写 `https://api.anthropic.com` 默认使用 `apiKey`，自定义网关默认使用 `token`。旧账号未设置认证方式时沿用 `token`。Claude Code 首次交互使用 API Key 时可能要求确认，详见 [Claude Code 认证说明](https://code.claude.com/docs/en/authentication#authentication-precedence)。

切换时 AIS 更新 `.claude/settings.local.json`，清除冲突的凭据、旧地址和旧模型，保留权限、MCP 设置和无关的环境变量。认证和地址请填在账号对应字段中。`ais cc` 与 `ais claude` 都可以传原生参数，例如 `ais cc --version`。

为避免用户级设置中的旧地址或旧凭据影响当前会话，AIS 在项目设置中显式填写地址并将未选中的认证变量设为空字符串。`ais cc` 使用独立的 `--settings` 临时文件传递本次连接配置，在进程退出时清理。请勿同时传入 `--settings`。升级后如提示配置不一致，请用 `ais use -t cc` 重新应用一次。

`ais env` 与网页环境变量页使用 `$CLAUDE_CONFIG_DIR/settings.json`，默认是 `~/.claude/settings.json`。

### Codex 集成

用 `ais codex` 启动会话、`exec` 或 `resume`。管理命令如 `codex login`、`codex doctor`、`codex features list` 直接使用原生 CLI。

```bash
ais add dev -t codex --base-url https://gateway.example.com --model my-model --use
ais codex
```

- 官方 API 可留空地址。自定义服务必须支持 **Responses API**。裸域名会补 `/v1`，已有路径会保留。填服务的 Base URL，省略末尾的 `/responses`。
- [Codex CLI 0.134.0 起](https://developers.openai.com/codex/config-advanced/#profiles)，每个 profile 使用独立的 `$CODEX_HOME/<name>.config.toml`。`CODEX_HOME` 默认为 `~/.codex`。AIS 按项目路径生成名称，并在项目的 `.codex-profile` 中记录它。
- `ais codex` 自动选择 profile，无需再传 `-p` 或 `--profile`。密钥通过子进程环境变量提供，默认变量名为 `AIS_USER_API_KEY`，无需手动导出。直接运行 `codex` 沿用自身配置。常规切换和启动不会改写全局 `config.toml` 或 `auth.json`。

#### 从旧版升级

1. 检查 `codex --version`，再执行 `ais use -t codex` 重新选择账号。旧 `chat` 和 `env` 账号生成的配置统一使用 `wire_api = "responses"`。仅支持 Chat Completions 的服务需要更换兼容端点。
2. 执行 `ais doctor` 查看本地诊断。若发现旧版 AIS 写入的 `wire_api = "chat"`，可运行 `ais doctor --fix`。它先备份 `$CODEX_HOME/config.toml`，再将能识别的旧 AIS provider 的协议改为 `responses`，保留手工配置的 provider 和登录信息。
3. 再执行 `ais doctor` 和 `ais codex`。仍有重复键或其他旧配置问题时，先备份再手动核对。**原文件和备份可能含明文密钥**，请自行审查并妥善清理，修复命令不负责删除凭据。

### CCR (Claude Code Router) 集成

[Claude Code Router](https://github.com/musistudio/claude-code-router) 是一个强大的 Claude Code 路由层，允许你无缝使用多个 AI 提供商和模型。

当你添加 **CCR** 类型账户并运行 `ais use` 时，工具会自动：
1. 更新 `~/.claude-code-router/config.json` 中的 Provider 和 Router 配置
2. 生成指向本地 CCR Router 的 `.claude/settings.local.json`
3. 自动重启 CCR Router 以应用更改

**前提条件：**
- 安装 Claude Code Router：`npm install -g @musistudio/claude-code-router`
- 启动 CCR Router：`ccr start`

#### 添加 CCR 账户

添加 CCR 账户时，你会看到有用的配置提示：

```bash
ais add my-ccr-account

? Select account type: CCR

📝 CCR Configuration Tips:
   • CCR configuration will be stored in ~/.claude-code-router/config.json
   • You need to provide Provider name and models
   • Router configuration will be automatically updated

? Enter API Key: sk-xxx...
? Enter API URL: http://localhost:3000/v1/chat/completions
? Enter Provider name: Local-new-api
? Enter default model: gemini-2.5-flash
? Enter background model: gemini-2.5-flash
? Enter think model: gemini-2.5-pro
```

**重要说明：**
- 默认 API URL 是 `http://localhost:3000/v1/chat/completions`
- 你需要指定三个模型：default、background 和 think
- 模型会在 Provider 配置中自动去重

#### 在项目中使用 CCR

使用 CCR 账户运行 `ais use` 后：

```bash
cd ~/my-project
ais use my-ccr-account

# 输出：
# ✓ Switched to account 'my-ccr-account' for current project.
# 🔄 Restarting CCR Router...
# ✓ CCR Router restarted successfully
# ✓ CCR configuration updated at: ~/.claude-code-router/config.json
# ✓ Claude configuration generated at: .claude/settings.local.json
#
# 📖 Next Steps:
#    Start interactive session: claude
#    This will enter project-level interactive mode
#    Claude Code will use CCR Router to route requests
```

工具会：
1. **更新 CCR 配置**：在 `~/.claude-code-router/config.json` 中添加/更新 Provider
2. **更新 Router**：设置 default、background 和 think 模型
3. **生成 Claude 配置**：创建 `.claude/settings.local.json`，`ANTHROPIC_BASE_URL` 指向 CCR Router
4. **重启 CCR**：自动运行 `ccr restart` 以应用更改

#### 使用 CCR 运行 Claude

启动 Claude 交互会话：

```bash
# 在项目目录中
claude

# Claude Code 会自动使用 CCR Router
# 请求会根据你的 CCR 配置进行路由
```

#### CCR 配置结构

在 `~/.claude-code-router/config.json` 中生成的配置：

```json
{
  "PORT": 3456,
  "Providers": [
    {
      "api_base_url": "http://localhost:3000/v1/chat/completions",
      "api_key": "sk-xxx...",
      "models": ["gemini-2.5-flash", "gemini-2.5-pro"],
      "name": "Local-new-api"
    }
  ],
  "Router": {
    "default": "Local-new-api,gemini-2.5-flash",
    "background": "Local-new-api,gemini-2.5-flash",
    "think": "Local-new-api,gemini-2.5-pro"
  }
}
```

在 `.claude/settings.local.json` 中生成的配置：

```json
{
  "env": {
    "ANTHROPIC_AUTH_TOKEN": "your-api-key",
    "ANTHROPIC_BASE_URL": "http://127.0.0.1:3456"
  }
}
```

#### 在不同项目间切换

每个项目可以使用不同的 CCR 配置：

```bash
# 项目 A
cd ~/project-a
ais use ccr-account-1
claude

# 项目 B
cd ~/project-b
ais use ccr-account-2
claude
```

#### CCR 故障排除

**检查 CCR 配置**
```bash
# 查看你的 CCR 配置
cat ~/.claude-code-router/config.json

# 查看 Claude 配置
cat .claude/settings.local.json

# 或使用 doctor 命令
ais doctor
```

**CCR Router 未安装**
- 从 npm 安装：`npm install -g @musistudio/claude-code-router`
- 访问项目页面：https://github.com/musistudio/claude-code-router

**CCR Router 未重启**
- 确保 CCR CLI 已安装并在 PATH 中可用
- 如果自动重启失败，手动运行 `ccr restart`
- 检查 CCR Router 是否运行：`ccr status`

**Claude 未使用 CCR Router**
- 验证 `.claude/settings.local.json` 中的 `ANTHROPIC_BASE_URL` 指向正确的端口
- 检查 CCR Router 是否在配置的端口上运行
- 配置更改后重启 Claude Code

### Droids 集成

当你添加 **Droids** 类型账户并运行 `ais use` 时，工具会自动在项目目录中创建 `.droids/config.json` 配置文件。

#### 添加 Droids 账户

添加 Droids 账户时，你会看到有用的配置提示：

```bash
ais add my-droids-account

? Select account type: Droids

📝 Droids Configuration Tips:
   • Droids configuration will be stored in .droids/config.json
   • API URL is optional (defaults to Droids default endpoint)
   • You can configure custom models and settings

? Enter API Key: sk-xxx...
? Enter API URL (optional): https://api.example.com
? Do you want to specify a model? (Optional) Yes
? Enter model name: droids-model-v1
```

#### 在项目中使用 Droids

使用 Droids 账户运行 `ais use` 后：

```bash
cd ~/my-project
ais use my-droids-account

# 输出：
# ✓ Switched to account 'my-droids-account' for current project.
# ✓ Droids configuration generated at: .droids/config.json
#
# 📖 Next Steps:
#    Start interactive session: droid
#    This will enter project-level interactive mode
#    Droids will automatically use the configuration from .droids/config.json
```

工具会创建：
- **项目配置**：`.droids/config.json` 包含你的账户设置

#### 运行 Droids

启动 Droids 交互会话：

```bash
# 在项目目录中
droid

# Droids 会自动从 .droids/config.json 加载配置
```

#### Droids 配置结构

在 `.droids/config.json` 中生成的配置：

```json
{
  "apiKey": "your-api-key",
  "baseUrl": "https://api.example.com",
  "model": "droids-model-v1",
  "customSettings": {
    "CUSTOM_VAR": "value"
  }
}
```

#### 在不同项目间切换

每个项目可以使用不同的 Droids 账户：

```bash
# 项目 A
cd ~/project-a
ais use droids-account-1
droid

# 项目 B
cd ~/project-b
ais use droids-account-2
droid
```

#### Droids 故障排除

**检查 Droids 配置**
```bash
# 查看你的 Droids 配置
cat .droids/config.json

# 或使用 doctor 命令
ais doctor
```

**Droids CLI 未找到**
- 确保 Droids CLI 已安装并在 PATH 中可用
- 运行 `droid --version` 验证安装

#### 自定义环境变量

运行 `ais add -t cc --advanced`，按提示分别填写变量名和值。输入变量名时直接回车即可结束。也可以使用 `ais ui` 编辑，再应用该账号。

例如，变量 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 的值设为 `1` 可关闭非必要网络流量。Claude Code 的自定义变量写入 `.claude/settings.local.json`。

## 使用示例

### 示例 1：设置多个账户

```bash
# 添加个人 Claude 账户
ais add personal-claude

# 添加工作 Claude 账户
ais add work-claude

# 添加 Codex 账户
ais add codex-dev -t codex

# 添加 Droids 账户
ais add droids-dev

# 列出所有账户
ais list
```

### 示例 2：为不同项目使用不同账户

```bash
# 在个人项目中
cd ~/my-personal-project
ais use personal-claude

# 在工作项目中
cd ~/work/company-project
ais use work-claude

# 检查激活的账户
ais info
```

### 示例 3：管理账户

```bash
# 查看所有账户
ais list

# 检查当前账户
ais current

# 导出账户配置
ais export personal-claude

# 删除旧账户
ais remove old-account

# 查看配置位置
ais paths
```

### 示例 4：诊断问题

```bash
# 如果 Claude Code 使用了错误的账户
cd ~/your-project
ais doctor

# 根据诊断建议操作
# 然后重新设置账户
ais use correct-account
```

## 安全注意事项

- `~/.ai-account-switch/config.json`、Claude Code 和 Droids 的项目配置及导出 JSON 可能含明文密钥。仅在可信项目中使用，不要共享这些文件或将其提交到版本库。
- 在 Git 项目根目录，AIS 会补充 `.gitignore`。请确认 `.ais-project-config`、`.claude/settings.local.json`、`.codex-profile` 和 `.droids/config.json` 未被 Git 跟踪。已有的跟踪记录不会因新增忽略规则而消失。

## 平台兼容性

| 平台 | 状态 | 备注 |
|------|------|------|
| macOS | ✅ 完全支持 | 已在 macOS 10.15+ 上测试 |
| Linux | ✅ 完全支持 | 已在 Ubuntu 20.04+ 上测试 |
| Windows | ✅ 完全支持 | 已在 Windows 10+ 上测试 |

## 系统要求

- **Node.js**: >= 18.0.0
- **npm**: >= 7.0.0

可用以下命令检查当前版本。
```bash
node --version
npm --version
```

如果需要升级 Node.js，请访问 [nodejs.org](https://nodejs.org/) 或使用版本管理器如 [nvm](https://github.com/nvm-sh/nvm)。

## 项目结构

```
ai-agent-user-swith/
├── bin/
│   └── ais.js              # 可执行入口点
├── src/
│   ├── index.js            # 主 CLI 程序
│   ├── commands/           # 命令实现
│   ├── generators/         # 各工具配置生成
│   ├── ui/                 # 账号管理页面资源
│   └── config.js           # 配置管理器
├── .github/
│   └── workflows/
│       └── release.yml     # GitHub Actions 自动发布
├── package.json
├── .gitignore
├── .npmignore
├── README.md               # 中文文档
└── README_EN.md            # 英文文档
```

## 故障排除

### 命令未找到：ais

如果安装后出现此错误，确保已链接包：

```bash
npm link
```

### 权限被拒绝

在 Unix 系统上，确保 bin 文件可执行：

```bash
chmod +x bin/ais.js
```

### 未找到账户

确保你已添加至少一个账户：

```bash
ais add
```

### Claude Code 使用了错误的账户

运行 `ais current cc` 和 `ais doctor`，确认绑定和认证方式。检查终端与 `~/.claude/settings.json` 里是否还设置了其他凭据或地址，尤其是优先级更高的 `ANTHROPIC_AUTH_TOKEN`。只调整有冲突的项，然后执行 `ais use -t cc`，用 `ais cc` 启动新会话并通过 `/status` 核对。

### 在子目录中未找到项目配置

用 `ais status` 或 `ais paths` 检查当前项目路径。嵌套的 Git 仓库和更近的 `.ais-project-config` 会阻止继续向上查找。在目标目录重新执行 `ais use` 即可绑定。

### MCP (Model Context Protocol) 集成

AIS 支持全局管理 MCP 服务器并按项目启用。MCP 服务器为 Claude Code 扩展额外的工具和功能。

你可以通过 **CLI 命令**和 **Web UI** 两种方式管理 MCP 服务器。

#### Web UI 管理（推荐）

管理 MCP 服务器最简单的方式是通过 Web UI：

```bash
ais ui
```

然后点击 **"MCP 服务器"** 标签页：

**功能：**
- ✅ **添加 MCP 服务器**：点击"+ 添加 MCP 服务器"添加新服务器
  - 选择服务器类型：stdio、sse 或 http
  - 填写配置（命令、URL、环境变量等）
  - 添加描述便于识别
- ✅ **编辑服务器**：点击"编辑"修改现有服务器配置
- ✅ **测试连接**：点击"测试连接"验证服务器可用性
- ✅ **启用/禁用**：一键切换当前项目的服务器状态
- ✅ **搜索和筛选**：快速按名称或类型查找服务器
- ✅ **删除服务器**：删除不再需要的服务器
- ✅ **同步配置**：点击"同步配置"同步到 Claude Code

**优势：**
- 直观的可视化界面
- 实时验证
- 无需记忆命令语法
- 一目了然查看所有服务器
- 状态指示器（已启用/未启用）
- 支持中英文

**示例工作流程：**
1. 启动 Web UI：`ais ui`
2. 点击"MCP 服务器"标签页
3. 点击"+ 添加 MCP 服务器"
4. 选择类型："stdio"
5. 输入命令："npx"
6. 输入参数："@modelcontextprotocol/server-filesystem,/path"
7. 点击"保存"
8. 点击"测试连接"验证
9. 点击"启用"为当前项目启用

#### CLI 管理

你也可以通过 CLI 命令管理 MCP 服务器：

##### 添加 MCP 服务器

交互式添加新的 MCP 服务器：

```bash
ais mcp add filesystem
```

你将被提示配置：
- **服务器类型**：stdio、sse 或 http
- **命令和参数**（stdio 类型）
- **URL**（sse/http 类型）
- **环境变量**（可选）
- **请求头**（sse/http 可选）
- **描述**（可选）

**示例：添加 stdio MCP 服务器**
```bash
$ ais mcp add filesystem
? 选择 MCP 服务器类型: stdio
? 输入命令: npx
? 输入参数（逗号分隔）: @modelcontextprotocol/server-filesystem,/Users/user/workspace
? 添加环境变量? 是
? 环境变量 (KEY=VALUE): ALLOWED_PATHS=/Users/user/workspace
? 添加另一个? 否
? 输入描述: 文件系统访问 MCP 服务器
✓ MCP 服务器 'filesystem' 添加成功！
```

##### 列出 MCP 服务器

查看所有配置的 MCP 服务器：

```bash
ais mcp list
```

输出显示服务器名称、类型、启用状态和描述。

##### 为项目启用 MCP 服务器

为当前项目启用 MCP 服务器：

```bash
cd ~/my-project
ais mcp enable filesystem
```

这将：
1. 将服务器添加到项目的启用列表
2. 更新 `.claude/settings.local.json` 的 MCP 配置
3. 使 MCP 服务器在此项目中对 Claude Code 可用

##### 管理 MCP 服务器

```bash
# 显示 MCP 服务器详情
ais mcp show filesystem

# 更新 MCP 服务器配置
ais mcp update filesystem

# 为当前项目禁用 MCP 服务器
ais mcp disable filesystem

# 显示当前项目已启用的 MCP 服务器
ais mcp enabled

# 同步 MCP 配置到 Claude Code
ais mcp sync

# 删除 MCP 服务器
ais mcp remove filesystem
```

## 贡献

欢迎贡献！你可以：
- 报告 bug
- 建议新功能
- 提交 pull request

## 许可证

MIT License - 欢迎在你的项目中使用此工具！

## 更新日志
### v1.9.1
- **codex帐号添加env 配置方式**：
  - codex 支持env 临时export user-api-key 的方式认证.
### v1.9.0
- **账号ID功能**：
  - 为每个账号自动分配唯一数字ID（从1开始递增）
  - 支持通过ID快速切换账号：`ais use 1`
  - 支持通过ID删除账号：`ais remove 2`
  - 支持通过ID导出账号：`ais export 3`
  - 账号列表展示格式优化：`[ID] AccountName`
  - ID使用黄色高亮显示，更加清晰可见
  - 完全向后兼容：已有账号自动分配ID
  - 交互式选择账号时同时显示ID和名称
- **文档更新**：
  - 更新所有命令说明，添加ID使用示例
  - 中英文README同步更新
  - Help命令输出优化

### v1.7.0
- **MCP Web UI 管理**：
  - 通过 Web UI 完整管理 MCP 服务器
  - 标签页导航系统（账号管理 / MCP 服务器）
  - 直观界面添加、编辑、删除 MCP 服务器
  - 测试 MCP 服务器连接
  - 一键启用/禁用项目级服务器
  - 搜索和筛选功能
  - 实时验证和状态指示器
  - 完整的中英文支持
- **MCP CLI 集成**：
  - 使用 `ais mcp` 命令全局管理 MCP 服务器
  - 项目级 MCP 服务器启用/禁用功能
  - 支持 stdio、sse 和 http MCP 服务器类型
  - 自动生成 Claude Code 的 MCP 配置
  - 命令：`ais mcp add`、`ais mcp list`、`ais mcp show`、`ais mcp update`、`ais mcp remove`
  - 项目命令：`ais mcp enable`、`ais mcp disable`、`ais mcp enabled`、`ais mcp sync`
  - 交互式 MCP 服务器配置，带验证
  - 支持 MCP 服务器的环境变量和请求头
- **Bug 修复**：
  - 修复添加标签页后账号数据不显示的问题
  - 修复 "switchTab is not defined" 错误
  - 修复搜索结果提示信息不正确的问题
- **改进**：
  - 更好的用户体验，提示信息更清晰
  - 现代 JavaScript 实践（事件监听器）
  - 改进代码质量和可维护性
  - 32 个自动化测试全部通过

### v1.6.0
- **CCR (Claude Code Router) 集成**：
  - 完整支持 Claude Code Router
  - 自动生成 `~/.claude-code-router/config.json` 配置
  - Provider 和 Router 配置管理
  - 配置更改后自动重启 CCR Router
  - Claude Code 与本地 CCR Router 端点集成
  - 支持 default、background 和 think 模型路由
- **Web UI 增强**：
  - 添加账户状态检查，带颜色指示器（绿色：可用，橙色：不稳定，红色：不可用）
  - 状态结果会保存并在页面加载时显示
  - 实时状态检查，带"状态检查"按钮
  - 改进账户卡片布局，状态显示在右上角
  - 状态检查期间增强视觉反馈
- **配置改进**：
  - CCR 账户自动生成 CCR 和 Claude 两种配置
  - 从 CCR 配置动态读取端口用于 Claude 集成
  - 更好的错误处理和用户反馈

### v1.5.7
- **Droids 集成**：
  - 完整支持 Droids AI 助手
  - 自动生成 `.droids/config.json` 配置文件
  - Droids 账户的简单模型配置
  - 交互会话命令：`droid`
  - 增强 `ais doctor` 命令，支持 Droids 配置检测
- **UI 增强**：
  - 添加类型筛选下拉框，快速过滤账户
  - 按类型为账户卡片着色（Claude: 蓝色，Codex: 紫色，Droids: 绿色，Other: 橙色）
  - 账户卡片左侧边框颜色指示器
  - 改进视觉层次和用户体验
- **模型配置改进**：
  - 为不同账户类型分离模型配置
  - Claude: 复杂的模型组，支持多个模型设置
  - Codex/Droids: 简单的模型字段，配置更直观
  - 所有模型设置移至可折叠的"高级配置"区域
- **更好的用户指引**：
  - 增强 `ais use` 命令，提供清晰的下一步操作说明
  - 为每个 AI 助手提供特定类型的使用示例
  - 交互模式提示而非一次性命令示例

### v1.5.1
- **Codex 集成增强**：
  - 完整支持 Codex CLI 的 profile 配置
  - 自动为 Codex 账户生成 `~/.codex/config.toml` profiles
  - 项目级 `.codex-profile` 文件方便引用 profile
  - 智能 API URL 处理：自动添加 `/v1` 路径（如果缺少）
  - 使用 OpenAI 兼容的 `wire_api = "chat"` 格式
  - 通过正确配置防止 Cloudflare 400 错误
- **用户体验改进**：
  - 添加 Codex 账户时显示配置提示
  - 账户创建后显示使用说明
  - 增强 `ais doctor` 命令，支持 Codex 配置检测
  - 改进 TOML 文件中的重复 profile 清理
- **Bug 修复**：
  - 修复 Codex 配置中的重复 profile key 错误
  - 改进 profile 删除的正则表达式模式
  - 分离 Claude 和 Codex 配置生成逻辑
- **文档更新**：
  - README 中添加全面的 Codex 集成指南
  - 常见 Codex 问题的故障排除部分
  - 多项目 Codex 使用示例

### v1.5.0
- **模型组管理系统**：
  - 重构模型配置为灵活的模型组（Model Groups）系统
  - 每个账户可以拥有多个不同配置的模型组
  - 快速切换模型组，自动更新 Claude 配置
- **新增 CLI 命令**：
  - `ais model list/ls` - 列出当前账户的所有模型组
  - `ais model add [name]` - 创建新的模型组
  - `ais model use <name>` - 切换到不同的模型组
  - `ais model remove/rm [name]` - 删除模型组
  - `ais model show [name]` - 显示模型组配置详情
- **功能增强**：
  - 增强账户创建流程，支持模型组配置
  - Web UI 更新，支持可折叠的模型组管理界面
  - 修复切换账户时模型配置不更新的问题
  - 优化 CLI 输出颜色一致性
  - DEFAULT_MODEL 自动填充其他未设置的模型配置
- **向后兼容**：
  - 保持对旧 modelConfig 结构的支持
  - 现有账户无需迁移即可继续使用

### v1.4.0
- **添加 Web UI 管理界面**：
  - 现代化单页面应用，支持深色/浅色主题
  - 中英文双语支持，默认中文
  - 可视化账号管理：增删改查一目了然
  - 导入/导出功能：批量管理账号配置
  - 实时搜索过滤账号
  - 自定义环境变量配置
  - 主题自动跟随系统设置
  - iOS 风格的主题切换开关
- **端口优化**：
  - UI 服务器使用随机高位端口（49152-65535）
  - 自动检测端口冲突并重试
- **界面改进**：
  - 修复账号卡片按钮位置不一致问题
  - 按钮始终固定在卡片底部
- **移除组织 ID 配置**：
  - 简化账号配置流程
  - 移除 CLI 和 UI 中的组织 ID 选项

### v1.3.0
- **改进自定义环境变量输入**：
  - 支持单行 `KEY=VALUE` 格式输入（例如：`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`）
  - 配置过程中实时显示已添加的变量
  - 直接按回车即可完成变量添加
  - 更清晰的错误提示和用户指引
- 增强文档，添加详细的示例和使用说明

### v1.2.0
- 添加账户自定义环境变量支持
- 添加 `ais doctor` 命令用于配置诊断
- 增强 `ais help` 显示所有新功能
- 更新安装文档（npm 作为推荐安装方式）
- 改进 PATH 配置说明
- 在 `ais list` 和 `ais info` 中显示自定义环境变量

### v1.1.0
- 添加智能目录检测（在任何子目录中工作）
- 自动生成 Claude Code `.claude/settings.local.json` 配置
- 在 `ais info` 命令中显示项目根目录
- 改进跨平台兼容性

### v1.0.0
- 初始版本
- 基本账户管理（添加、列出、删除）
- 项目级账户切换
- 跨平台支持
- 交互式 CLI 提示
- 账户导出功能

## 未来增强

未来版本的潜在功能：
- 账户验证
- 批量导入/导出
- 账户模板
- 环境变量导出
- 账户共享（加密）
- 云同步支持
- 账户使用统计

## 支持

如果遇到任何问题或有疑问：
1. 查看故障排除部分
2. 查看现有 issues
3. 创建新 issue 并提供详细信息

---

**祝你与 AI 助手编码愉快！** 🤖
