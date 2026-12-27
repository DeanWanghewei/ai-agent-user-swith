# AI Account Switch (ais)

[简体中文](README.md) | English

Choose independent **Codex, Claude Code, Gemini, Qwen, OpenCode and other CLI accounts** in the same project. Run `ais agents --installed` to discover local clients or `ais ui` to manage accounts in your browser.

## Features

- **Cross-Platform**: Works seamlessly on macOS, Linux, and Windows
- **Multiple Accounts**: Store and manage multiple AI service accounts
- **Project accounts** — `ais status` shows the project path and each tool’s account
- **Smart Directory Detection**: Works in any subdirectory of your project (like git)
- **Claude Code** — API key and Bearer token authentication, preserving local permissions and other settings
- **Codex CLI** — standalone Responses profiles that leave your global login intact
- **Secure Storage**: Account credentials stored locally in your home directory
- **Interactive CLI**: Easy-to-use interactive prompts for all operations
- **Account Types**: Support for Claude, Codex, CCR (Claude Code Router), Droids, and other AI services
- **Web UI**: Modern web interface with account status checking and management
- **MCP Web UI Management**: Complete MCP (Model Context Protocol) server management through Web UI
  - Add, edit, delete MCP servers with intuitive interface
  - Support for stdio, sse, and http server types
  - Test MCP server connections
  - Enable/disable servers per project
  - Search and filter functionality
  - Full internationalization (Chinese/English)

## Installation

### npm Installation (Recommended)

```bash
npm install -g ai-account-switch
```

After installation, the `ais` command will be available globally.

**Troubleshooting**: If you encounter "command not found" after installation:

```bash
# Check npm global bin path
npm config get prefix

# Add to PATH (Linux/macOS)
export PATH="$PATH:$(npm config get prefix)/bin"

# On Windows, add to system PATH: %APPDATA%\npm
```

### Install from Source

```bash
# Clone the repository
git clone https://github.com/DeanWanghewei/ai-agent-user-swith.git
cd ai-agent-user-swith

# Install dependencies
npm install

# Link the CLI tool globally
npm link
```

## Usage

### Quick Start

Install the CLI you plan to use and check `codex --version` or `claude --version`. Codex CLI requires 0.134.0 or later.

Run `ais` in the project directory to open the menu. The first interactive `ais codex` or `ais cc` also offers to select or add an account. AIS manages API credentials and endpoints. The native tools manage your existing subscription logins.

#### Choose a client

Run `ais agents` for the full list. `ais agents --installed` checks PATH without running any clients. Use the tool name with `ais add -t`, `ais use -t`, `ais current` and `ais <tool>`.

```bash
ais agents --installed
ais add research -t gemini --use
ais gemini -p "Summarize this project"
ais add review -t opencode --model my-model --base-url https://gateway.example.com/v1 --use
ais opencode run "Review recent changes"
```

| Client and native documentation | Tool | Account |
|---|---|---|
| [Codex CLI](https://developers.openai.com/codex/config-advanced/#profiles) | `codex` | Responses API, Codex CLI ≥ 0.134.0 |
| [Claude Code](https://code.claude.com/docs/en/authentication) | `cc` | Anthropic API key or bearer token |
| [Gemini CLI](https://geminicli.com/docs/reference/configuration/) | `gemini` | Gemini API key, optional endpoint and model |
| [Qwen Code](https://qwenlm.github.io/qwen-code-docs/en/users/configuration/auth/) | `qwen` | DashScope China by default, supports a custom gateway |
| [OpenCode](https://opencode.ai/docs/providers/) | `opencode` | Chat Completions, model ID required |
| [Kilo CLI](https://kilo.ai/docs/code-with-ai/platforms/cli) | `kilo` | Chat Completions, model ID required |
| [Kimi Code CLI](https://www.kimi.com/code/docs/en/kimi-code-cli/configuration/env-vars) | `kimi` | Requires `KIMI_MODEL_*` support, defaults to `kimi-for-coding` |
| [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli) | `copilot` | Fine-grained GitHub token with Copilot Requests permission |
| [Cursor CLI](https://cursor.com/changelog/cli-jan-08-2026) | `cursor` | Cursor API key for `cursor-agent` |
| [Amp CLI](https://ampcode.com/docs/cli) | `amp` | Amp access token |
| [Factory Droid](https://github.com/Factory-AI/droid-action) | `factory` | Factory API key for `droid` |
| [Continue CLI](https://docs.continue.dev/cli/quickstart) | `cn` | Continue Hub token, uses native model configuration |
| [Mistral Vibe](https://docs.mistral.ai/vibe/code/cli/api-keys-profiles) | `vibe` | Mistral API key, optional configured model alias |
| [Aider](https://aider.chat/docs/llms/openai-compat.html) | `aider` | OpenAI-compatible API, model ID required |
| [Goose](https://github.com/aaif-goose/goose/blob/main/documentation/docs/getting-started/providers.md) | `goose` | OpenAI provider, model ID required |
| [Qoder CLI](https://docs.qoder.com/cli/authentication) | `qoder` | Qoder personal access token |
| [CodeBuddy Code](https://www.codebuddy.cn/docs/cli/iam) | `codebuddy` | China edition API key |

**When settings apply.** For the additional clients, `ais use` remembers the selection. Launch via `ais <tool>` to pass the latest account to that process. These adapters leave native logins in place and write no credentials to the project. Direct native launches use their own settings. The AIS account store in your home directory and exported JSON contain plaintext credentials. The legacy `droids` option still writes `.droids/config.json`. Use `-t factory` for Factory API keys.

**Reuse a gateway.** Between Codex, Qwen, OpenCode, Kilo, Aider and Goose, `--from` copies the existing key and endpoint to an independent account. You can change the model. Existing names and endpoint overrides are refused. Check that the provider supports the target protocol. Codex uses Responses and the other five use Chat Completions.

```bash
ais add review-kilo -t kilo --from review --use
ais add review-codex -t codex --from review --model my-responses-model
```

**Compatibility notes**

- Gemini CLI 0.73.0 supports a per-run authentication override. Older versions and organization policies may affect the result. Use HTTPS or local HTTP.
- Qwen Code runs with `--bare` so a saved provider with a matching model cannot override the account. This also skips preferences, extensions and MCP loading. The default model is `qwen3-coder-plus`. Set the correct regional endpoint for international DashScope accounts.
- OpenCode 1.19.6 and Kilo CLI 7.11.3 were tested with a loopback provider. AIS selects the model and provider for the session. Run the native CLI directly to debug configuration, attach to a remote server or specify `-m` yourself.
- Copilot BYOK files and CodeBuddy `apiKeyHelper` or `models.json` can affect routing. CLI tokens do not switch IDE or browser logins.

#### First setup

Run either or both `add` commands and enter each API key at the prompt. `--use` selects the new account for this project immediately.

```bash
ais add work-codex -t codex --use
ais add work-cc -t cc --use
ais status
```

```bash
ais codex              # Launch Codex CLI
ais cc                 # Launch Claude Code
```

#### Switch between saved accounts

```bash
ais ls -t codex        # List Codex accounts
ais use -t cc          # Pick a Claude Code account
ais use work-codex     # A numeric ID from ais ls also works
ais current cc         # Check the Claude Code selection
ais current codex      # Check the Codex selection
ais status --json      # Read project status in scripts
```

`-t` is short for `--type`. Repeat `ais use` to regenerate settings. Start a new session after switching. Existing processes keep their previous settings. By default, `ais model` manages the project’s Claude Code account, even after switching Codex.

**Check that changes took effect.** Run `ais status`. If a tool needs reapplying, use the exact `ais use <ID>` command shown or click **Reapply** in the Web UI. Editing notes alone requires no action. The Codex launcher reads the key at startup, so rotating just that key requires no profile update.

In `ais status --json`, `activeAccounts` lists the selected accounts. Only mismatches add `staleAccounts`, such as `{"Claude":"team"}`. `ais current cc` prints the selected name. Starting `ais cc` or `ais codex` interactively without arguments offers to reapply mismatched settings and defaults to cancelling. With arguments or piped input the launcher exits with a nonzero status and leaves the files unchanged.

#### Custom endpoints and scripts

```bash
# Replace the example URL and model with your provider’s values
ais add relay -t cc --base-url https://gateway.example.com --auth-mode token --model my-model --use

# Bash / zsh with a key already supplied by your environment or secret manager
printf '%s\n' "$OPENAI_API_KEY" | ais add ci-codex -t codex --key-stdin --use
```

`--key-stdin` reads one line from a pipe. It requires a name and type and refuses to overwrite an existing account. In interactive mode, `--advanced` prompts for email, description, custom environment variables, and Claude model groups. See `ais add --help` for all options.

#### Switch in the Web UI

Run `ais ui` and check the project path before applying an account. Click `#ID` to copy its switch command. When editing, choose whether to save only or also apply to this project. JSON import provides a preview and skips duplicate names by default. Deleting an account leaves generated project files in place. They may still contain credentials.

The connection check sends a `HEAD` request without credentials. A 401 still indicates a reachable address. Confirm authentication and model access in a real session.

The server listens on a random port on `127.0.0.1`. Use `ais ui --no-open` to print the address without launching a browser. Closing the browser leaves the server running. Press `Ctrl+C` in the terminal to stop it.

### Commands Overview

| Command | Alias | Description |
|---------|-------|-------------|
| `ais` | - | Open the menu in an interactive terminal |
| `ais agents [--installed] [--json]` | `tools` | List supported clients and check local installation |
| `ais <tool> [args...]` | - | Launch the CLI using the selected project account |
| `ais add [name] [-t tool] [--use]` | - | Add an account and optionally apply it to this project |
| `ais list [-t tool]` | `ls` | List accounts and IDs, optionally filtered by tool |
| `ais use [name-or-id] [-t tool]` | - | Switch by name, ID, or interactive selection |
| `ais status [--json]` | - | Show the project path and each tool’s account, optionally as JSON |
| `ais info [tool]` | - | Show account details for one tool or the last selection |
| `ais current [tool]` | - | Print only the name, defaulting to the most recent selection |
| `ais codex [args...]` | - | Launch Codex CLI with the project account and forward native arguments |
| `ais cc [args...]` | `ais claude` | Launch Claude Code with the project account and forward native arguments |
| `ais remove [name-or-id]` | `rm` | Remove an account by name or ID |
| `ais model list` | `ls` | List model groups for this project’s Claude Code account |
| `ais model add [name]` | - | Add a new model group |
| `ais model use <name>` | - | Switch to a different model group |
| `ais model remove [name]` | `rm` | Remove a model group |
| `ais model show [name]` | - | Show model group configuration |
| `ais model refresh [name]` | - | Refresh model groups for a preset account |
| `ais mcp add [name]` | - | Add a new MCP server |
| `ais mcp list` | `ls` | List all MCP servers |
| `ais mcp show [name]` | - | Show MCP server details |
| `ais mcp update [name]` | - | Update MCP server configuration |
| `ais mcp remove [name]` | `rm` | Remove an MCP server |
| `ais mcp enable [name]` | - | Enable MCP server for current project |
| `ais mcp disable [name]` | - | Disable MCP server for current project |
| `ais mcp enabled` | - | Show enabled MCP servers |
| `ais mcp sync` | - | Sync MCP configuration to Claude Code |
| `ais ui [--no-open]` | - | Start the local Web UI, optionally without opening a browser |
| `ais paths` | - | Show configuration file paths |
| `ais doctor [--fix]` | - | Check local settings or opt in to repairing legacy AIS Codex providers |
| `ais export <name-or-id>` | - | Export account as JSON by name or ID |
| `ais help` | - | Display help information |
| `ais --version` | - | Show version number |

### Preset Providers

Run `ais add` to choose a built-in **Anthropic-compatible preset**. Check the Base URL, then enter your API key and choose a model group.

| Provider | Base URL | Recommended model (auto-latest) |
|---|---|---|
| GLM (Zhipu) | `https://open.bigmodel.cn/api/anthropic` | e.g. `glm-5.3` |
| MiniMax | `https://api.minimax.io/anthropic` | e.g. `MiniMax-M2.7` |
| Qwen (Alibaba) | `https://dashscope.aliyuncs.com/apps/anthropic` | e.g. `qwen3-coder-plus` |
| Kimi (Moonshot) | `https://api.moonshot.ai/anthropic` | e.g. `kimi-k3` |

```bash
ais add
# Select provider → GLM (or MiniMax / Qwen / Kimi / Custom)
# Confirm or edit the Base URL → enter API key → choose the active model group
```

- **Provider-level env** (all presets): `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS=1`
- **Model-group-level params** (follow the active group): e.g. GLM's `CLAUDE_CODE_AUTO_COMPACT_WINDOW=1000000`, `ENABLE_TOOL_SEARCH=0`
- Each preset ships two model groups — `latest` (all latest) and `balanced` (haiku uses a cheaper model); default active = `latest`
- A preset is just a starting point — every field (including model groups and special params) is editable, and you can add custom groups with `ais model add`
- The **Web UI** supports it too: the "Provider" dropdown at the top of the add-account modal

> Env layering: provider-level vars go into the account's `customEnv`; model-group-level vars go into the model-group config (`GROUP_ENV_KEYS`) and are applied **preserve-only** (only keys the group defines are set; user-set values are never removed).
>
> Upgrade migration: on the first run of a new version (interactive TTY only), you're prompted once to retrofit recommended config onto existing Claude accounts — non-destructive, opt-in, never silent.

#### Automatic model updates (no tool upgrade needed)

When a provider releases a new model (e.g. GLM-5.3) you do **not** need to wait for an ais release — two layers keep you current:

1. **Live discovery.** When adding a preset or running `ais model refresh`, AIS can query the matching provider’s same-origin model list with your API key. It refuses redirects. Changing the preset URL or passing `--model` during setup skips this request. If discovery fails or is unavailable, AIS uses recommended values.
2. **Remote registry**: recommended values come from [`presets.registry.json`](./presets.registry.json) at the repo root (cached locally for 24h; GitHub raw first, with a jsDelivr npm mirror fallback for networks where GitHub is blocked). The maintainer updates that single JSON and users pick it up within a day — no npm release required

**When the network is unreachable, ais silently falls back** to the local cache / values bundled with the package — no errors, no blocking. You can always edit model groups manually (`ais model add` / Web UI).

Upgrade an existing account to the latest models:

```bash
ais model refresh           # Preview updates for this project’s Claude Code account
ais model refresh <name>    # a specific account
ais model refresh --yes     # skip confirmation (for scripts)
```

Advanced: the `AIS_PRESETS_REGISTRY_URL` env var points ais at a custom registry (comma-separate several, e.g. an internal mirror); set it to `off` to disable remote registry updates. Provider model discovery runs separately.

### Advanced Usage

#### Show Configuration Paths

See where your configurations are stored:

```bash
ais paths
```

#### Diagnose configuration issues

Check `ais status` for the selected project and accounts, then run `ais doctor` to check local settings and CLI versions. It does not send a model request or verify API keys, credit balances, or model access.

#### Export Account Configuration

Export an account's configuration as JSON:

```bash
ais export my-claude-account
```

## Configuration

### Global Configuration

All accounts are stored globally in your home directory:

- **macOS/Linux**: `~/.ai-account-switch/config.json`
- **Windows**: `%USERPROFILE%\.ai-account-switch\config.json`

### Project Configuration

AIS searches upward for `.ais-project-config` and stops at the nearest Git root. On first use in a Git subdirectory, it writes settings at the repository root. If neither exists, AIS uses the current directory. Check the path with `ais status`.

The `activeAccounts` map in `.ais-project-config` records one account per tool. `activeAccount` retains the most recent selection. Older files gain the map on the next switch. CCR and Other share the Claude Code selection. Codex and Droids each have their own.

AIS records account IDs when switching. Recreating a deleted account under the same name requires a new selection. AIS also records fingerprints of applied custom variables so that reapplying can remove obsolete entries while keeping manual changes. Older projects gain this information on the next successful switch.

If a write fails during a switch, AIS tries to restore changed files and permissions. It keeps subsequent external edits and reports the affected paths. This recovery covers errors caught by the running process. A forced shutdown or power loss can interrupt it.

### Claude Code Integration

```bash
ais add direct -t cc --auth-mode apiKey --use
ais cc
```

| Authentication | Claude Code variable | Use for |
|---|---|---|
| `--auth-mode apiKey` | `ANTHROPIC_API_KEY` | Anthropic’s API or a gateway expecting `X-Api-Key` |
| `--auth-mode token` | `ANTHROPIC_AUTH_TOKEN` | Proxies that use `Authorization: Bearer` |

New Claude Code accounts default to `apiKey` for a blank URL or `https://api.anthropic.com` and `token` for custom gateways. Older accounts without an explicit mode keep using `token`. Claude Code may ask for confirmation the first time you use an API key interactively. See [Claude Code authentication](https://code.claude.com/docs/en/authentication#authentication-precedence).

When switching, AIS updates `.claude/settings.local.json` and clears conflicting credentials, old endpoints and models. It preserves permissions, MCP settings, and unrelated environment variables. Set the credential and URL in their dedicated account fields. Both `ais cc` and `ais claude` forward native arguments, for example `ais cc --version`.

The local settings explicitly set the endpoint and clear the unused credential with an empty string. To prevent inherited settings from overriding the selected credentials, `ais cc` supplies a private temporary `--settings` file and removes it when the child exits. Do not pass a second `--settings` option. If an older project reports a mismatch, reapply the account with `ais use -t cc`.

Both `ais env` and the Web UI use `$CLAUDE_CONFIG_DIR/settings.json` for user settings, defaulting to `~/.claude/settings.json`.

### Codex Integration

Use `ais codex` for sessions, `exec`, or `resume`. Run management commands such as `codex login`, `codex doctor`, and `codex features list` with the native CLI.

```bash
ais add dev -t codex --base-url https://gateway.example.com --model my-model --use
ais codex
```

- Leave the URL blank to use the OpenAI API. Custom providers must support the **Responses API**. AIS appends `/v1` to bare hosts and keeps existing paths. Supply the Base URL without a trailing `/responses`.
- [Codex CLI 0.134.0 and later](https://developers.openai.com/codex/config-advanced/#profiles) load standalone `$CODEX_HOME/<name>.config.toml` profiles. `CODEX_HOME` defaults to `~/.codex`. AIS derives the name from the project path and records it in `.codex-profile`.
- `ais codex` selects the profile automatically. Omit `-p` and `--profile`. The launcher supplies the key in the child process environment, using `AIS_USER_API_KEY` by default. No manual export is needed. Running `codex` directly uses its own defaults. Normal switches and launches leave the global `config.toml` and `auth.json` untouched.

#### Upgrading from an earlier version

1. Check `codex --version` and select your account again with `ais use -t codex`. Older `chat` and `env` accounts now generate `wire_api = "responses"`. Services that only support Chat Completions require a different endpoint.
2. Run `ais doctor` to inspect local settings. If it finds legacy AIS entries with `wire_api = "chat"`, you can run `ais doctor --fix`. This backs up `$CODEX_HOME/config.toml` first and changes the protocol to `responses` only for recognized legacy AIS providers. It leaves manual providers and login credentials intact.
3. Run `ais doctor` again and start `ais codex`. If you still see duplicate keys or other old settings, back up the file before reviewing it manually. **Both the original file and backups can contain plaintext keys.** Review and remove stale credentials yourself. The repair does not remove them.

### CCR (Claude Code Router) Integration

[Claude Code Router](https://github.com/musistudio/claude-code-router) is a powerful routing layer for Claude Code that allows you to use multiple AI providers and models seamlessly.

When you add a **CCR** type account and run `ais use`, the tool automatically:
1. Updates `~/.claude-code-router/config.json` with Provider and Router configuration
2. Generates `.claude/settings.local.json` pointing to the local CCR Router
3. Automatically restarts CCR Router to apply changes

**Prerequisites:**
- Install Claude Code Router: `npm install -g @musistudio/claude-code-router`
- Start CCR Router: `ccr start`

#### Adding a CCR Account

When adding a CCR account, you'll see helpful configuration tips:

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

**Important Notes:**
- Default API URL is `http://localhost:3000/v1/chat/completions`
- You need to specify three models: default, background, and think
- Models are automatically deduplicated in the Provider configuration

#### Using CCR with Your Project

After running `ais use` with a CCR account:

```bash
cd ~/my-project
ais use my-ccr-account

# Output:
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

The tool:
1. **Updates CCR Config**: Adds/updates Provider in `~/.claude-code-router/config.json`
2. **Updates Router**: Sets default, background, and think models
3. **Generates Claude Config**: Creates `.claude/settings.local.json` with `ANTHROPIC_BASE_URL` pointing to CCR Router
4. **Restarts CCR**: Automatically runs `ccr restart` to apply changes

#### Running Claude with CCR

Start Claude interactive session:

```bash
# In your project directory
claude

# Claude Code will automatically use CCR Router
# Requests are routed based on your CCR configuration
```

#### CCR Configuration Structure

The generated configuration in `~/.claude-code-router/config.json`:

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

The generated configuration in `.claude/settings.local.json`:

```json
{
  "env": {
    "ANTHROPIC_AUTH_TOKEN": "your-api-key",
    "ANTHROPIC_BASE_URL": "http://127.0.0.1:3456"
  }
}
```

#### Switching Between Projects

Each project can use a different CCR configuration:

```bash
# Project A
cd ~/project-a
ais use ccr-account-1
claude

# Project B
cd ~/project-b
ais use ccr-account-2
claude
```

#### Troubleshooting CCR

**Check CCR Configuration**
```bash
# View your CCR configuration
cat ~/.claude-code-router/config.json

# View Claude configuration
cat .claude/settings.local.json

# Or use the doctor command
ais doctor
```

**CCR Router not installed**
- Install from npm: `npm install -g @musistudio/claude-code-router`
- Visit the project page: https://github.com/musistudio/claude-code-router

**CCR Router not restarting**
- Make sure CCR CLI is installed and available in your PATH
- Run `ccr restart` manually if automatic restart fails
- Check if CCR Router is running: `ccr status`

**Claude not using CCR Router**
- Verify `ANTHROPIC_BASE_URL` in `.claude/settings.local.json` points to correct port
- Check CCR Router is running on the configured port
- Restart Claude Code after configuration changes

### Droids Integration

When you add a **Droids** type account and run `ais use`, the tool automatically creates a configuration file at `.droids/config.json` in your project directory.

#### Adding a Droids Account

When adding a Droids account, you'll see helpful configuration tips:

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

#### Using Droids with Your Project

After running `ais use` with a Droids account:

```bash
cd ~/my-project
ais use my-droids-account

# Output:
# ✓ Switched to account 'my-droids-account' for current project.
# ✓ Droids configuration generated at: .droids/config.json
#
# 📖 Next Steps:
#    Start interactive session: droid
#    This will enter project-level interactive mode
#    Droids will automatically use the configuration from .droids/config.json
```

The tool creates:
- **Project Configuration**: `.droids/config.json` with your account settings

#### Running Droids

Start Droids interactive session:

```bash
# In your project directory
droid

# Droids will automatically load configuration from .droids/config.json
```

#### Droids Configuration Structure

The generated configuration in `.droids/config.json`:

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

#### Switching Between Projects

Each project can use a different Droids account:

```bash
# Project A
cd ~/project-a
ais use droids-account-1
droid

# Project B
cd ~/project-b
ais use droids-account-2
droid
```

#### Troubleshooting Droids

**Check Droids Configuration**
```bash
# View your Droids configuration
cat .droids/config.json

# Or use the doctor command
ais doctor
```

**Droids CLI not found**
- Make sure Droids CLI is installed and available in your PATH
- Run `droid --version` to verify installation

#### Custom Environment Variables

Run `ais add -t cc --advanced` and enter the variable name and value at separate prompts. Leave the next variable name blank to finish. You can also edit variables in `ais ui` and reapply the account.

For example, set `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` to `1` to disable nonessential network traffic. Claude Code custom variables are stored in `.claude/settings.local.json`.

### MCP (Model Context Protocol) Integration

AIS supports managing MCP servers globally and enabling them per project. MCP servers extend Claude Code with additional tools and capabilities.

You can manage MCP servers through both **CLI commands** and **Web UI**.

#### Web UI Management (Recommended)

The easiest way to manage MCP servers is through the Web UI:

```bash
ais ui
```

Then click on the **"MCP 服务器" (MCP Servers)** tab to:

**Features:**
- ✅ **Add MCP Servers**: Click "+ 添加 MCP 服务器" to add new servers
  - Choose server type: stdio, sse, or http
  - Fill in configuration (command, URL, environment variables, etc.)
  - Add description for easy identification
- ✅ **Edit Servers**: Click "编辑" to modify existing server configurations
- ✅ **Test Connection**: Click "测试连接" to verify server availability
- ✅ **Enable/Disable**: Toggle servers for the current project with one click
- ✅ **Search & Filter**: Quickly find servers by name or type
- ✅ **Delete Servers**: Remove servers you no longer need
- ✅ **Sync Configuration**: Click "同步配置" to sync to Claude Code

**Benefits:**
- Intuitive visual interface
- Real-time validation
- No need to remember command syntax
- See all servers at a glance
- Status indicators (enabled/disabled)
- Supports Chinese and English

**Example Workflow:**
1. Start Web UI: `ais ui`
2. Click "MCP 服务器" tab
3. Click "+ 添加 MCP 服务器"
4. Select type: "stdio"
5. Enter command: "npx"
6. Enter arguments: "@modelcontextprotocol/server-filesystem,/path"
7. Click "保存"
8. Click "测试连接" to verify
9. Click "启用" to enable for current project

#### CLI Management

You can also manage MCP servers through CLI commands:

##### Adding an MCP Server

Add a new MCP server interactively:

```bash
ais mcp add filesystem
```

You'll be prompted to configure:
- **Server type**: stdio, sse, or http
- **Command and arguments** (for stdio type)
- **URL** (for sse/http types)
- **Environment variables** (optional)
- **Headers** (optional for sse/http)
- **Description** (optional)

**Example: Adding a stdio MCP server**
```bash
$ ais mcp add filesystem
? Select MCP server type: stdio
? Enter command: npx
? Enter arguments (comma-separated): @modelcontextprotocol/server-filesystem,/Users/user/workspace
? Add environment variables? Yes
? Environment variable (KEY=VALUE): ALLOWED_PATHS=/Users/user/workspace
? Add another? No
? Enter description: File system access MCP server
✓ MCP server 'filesystem' added successfully!
```

##### Listing MCP Servers

View all configured MCP servers:

```bash
ais mcp list
```

Output shows server name, type, enabled status, and description.

##### Enabling MCP Servers for a Project

Enable an MCP server for the current project:

```bash
cd ~/my-project
ais mcp enable filesystem
```

This will:
1. Add the server to the project's enabled list
2. Update `.claude/settings.local.json` with the MCP configuration
3. Make the MCP server available to Claude Code in this project

##### Managing MCP Servers

```bash
# Show MCP server details
ais mcp show filesystem

# Update MCP server configuration
ais mcp update filesystem

# Disable MCP server for current project
ais mcp disable filesystem

# Show enabled MCP servers for current project
ais mcp enabled

# Sync MCP configuration to Claude Code
ais mcp sync

# Remove an MCP server
ais mcp remove filesystem
```

#### MCP Configuration Structure

MCP servers are stored globally in `~/.ai-account-switch/config.json`:

```json
{
  "accounts": { ... },
  "mcpServers": {
    "filesystem": {
      "name": "filesystem",
      "type": "stdio",
      "command": "npx",
      "args": ["@modelcontextprotocol/server-filesystem", "/Users/user/workspace"],
      "env": {
        "ALLOWED_PATHS": "/Users/user/workspace"
      },
      "description": "File system access MCP server",
      "createdAt": "2025-01-03T00:00:00.000Z",
      "updatedAt": "2025-01-03T00:00:00.000Z"
    }
  }
}
```

Project-level enabled servers are stored in `.ais-project-config`:

```json
{
  "activeAccount": "my-account",
  "activeAccounts": { "Claude": "my-account", "Codex": "work-codex" },
  "projectPath": "/path/to/project",
  "setAt": "2025-01-03T00:00:00.000Z",
  "enabledMcpServers": ["filesystem"]
}
```

When enabled, MCP servers are automatically added to `.claude/settings.local.json`:

```json
{
  "env": { ... },
  "permissions": { ... },
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["@modelcontextprotocol/server-filesystem", "/Users/user/workspace"],
      "env": {
        "ALLOWED_PATHS": "/Users/user/workspace"
      }
    }
  }
}
```

#### MCP Server Types

**stdio**: Communicates via standard input/output
- Requires: `command`, `args`
- Optional: `env`

**sse**: Server-Sent Events
- Requires: `url`
- Optional: `headers`

**http**: HTTP requests
- Requires: `url`
- Optional: `headers`

## Examples

### Example 1: Setting Up Multiple Accounts

```bash
# Add your personal Claude account
ais add personal-claude

# Add your work Claude account
ais add work-claude

# Add a Codex account
ais add codex-dev -t codex

# Add a Droids account
ais add droids-dev

# List all accounts
ais list
```

### Example 2: Using Different Accounts for Different Projects

```bash
# In your personal project
cd ~/my-personal-project
ais use personal-claude

# In your work project
cd ~/work/company-project
ais use work-claude

# Check what's active
ais info
```

### Example 3: Managing Accounts

```bash
# View all accounts
ais list

# Check current account
ais current

# Export an account config
ais export personal-claude

# Remove old accounts
ais remove old-account

# View config locations
ais paths
```

## Security Notes

- `~/.ai-account-switch/config.json`, Claude Code and Droids project settings, and exported JSON may contain plaintext API keys. Use trusted projects only. Keep these files private and out of version control.
- At a Git project root, AIS updates `.gitignore`. Verify that `.ais-project-config`, `.claude/settings.local.json`, `.codex-profile` and `.droids/config.json` are untracked. Adding ignore rules does not untrack existing files.

## Platform Compatibility

| Platform | Status | Notes |
|----------|--------|-------|
| macOS | ✅ Fully Supported | Tested on macOS 10.15+ |
| Linux | ✅ Fully Supported | Tested on Ubuntu 20.04+ |
| Windows | ✅ Fully Supported | Tested on Windows 10+ |

## Requirements

- **Node.js**: >= 18.0.0
- **npm**: >= 7.0.0

Check the installed versions with these commands.
```bash
node --version
npm --version
```

If you need to upgrade Node.js, visit [nodejs.org](https://nodejs.org/) or use a version manager like [nvm](https://github.com/nvm-sh/nvm).

## Project Structure

```
ai-agent-user-swith/
├── bin/
│   └── ais.js              # Executable entry point
├── src/
│   ├── index.js            # Main CLI program
│   ├── commands/           # Command implementations
│   ├── generators/         # Tool-specific configuration
│   ├── ui/                 # Account page assets
│   └── config.js           # Configuration manager
├── package.json
├── .gitignore
└── README.md
```

## Troubleshooting

### Command not found: ais

If you get this error after installation, make sure you've linked the package:

```bash
npm link
```

### Permission denied

On Unix systems, ensure the bin file is executable:

```bash
chmod +x bin/ais.js
```

### No accounts found

Make sure you've added at least one account:

```bash
ais add
```

### Claude Code uses wrong account

Use `ais current cc` and `ais doctor` to confirm your selection and authentication mode. Check your shell and `~/.claude/settings.json` for conflicting credentials or URLs, especially the higher-priority `ANTHROPIC_AUTH_TOKEN`. Adjust only the conflicting settings. Run `ais use -t cc`, open a new session with `ais cc`, and verify with `/status`.

### Project config not found in subdirectory

Check the project path with `ais status` or `ais paths`. A nested Git repository or a closer `.ais-project-config` stops the search. Run `ais use` again in the intended project.

## Contributing

Contributions are welcome! Feel free to:
- Report bugs
- Suggest new features
- Submit pull requests

## License

MIT License - feel free to use this tool in your projects!

## Changelog

### v1.9.0
- **Account ID Feature**:
  - Automatically assign unique numeric ID to each account (starting from 1)
  - Quick account switching by ID: `ais use 1`
  - Remove account by ID: `ais remove 2`
  - Export account by ID: `ais export 3`
  - Optimized account list display format: `[ID] AccountName`
  - ID displayed in yellow color for better visibility
  - Fully backward compatible: existing accounts automatically assigned IDs
  - Interactive selection shows both ID and name
- **Documentation Updates**:
  - Updated all command descriptions with ID usage examples
  - Synchronized Chinese and English README
  - Optimized help command output

### v1.7.0
- **MCP Web UI Management**:
  - Complete MCP server management through Web UI
  - Tab navigation system (Accounts / MCP Servers)
  - Add, edit, delete MCP servers with intuitive interface
  - Test MCP server connections
  - Enable/disable servers per project with one click
  - Search and filter functionality
  - Real-time validation and status indicators
  - Full internationalization (Chinese/English)
- **MCP CLI Integration**:
  - Global MCP server management with `ais mcp` commands
  - Project-level MCP server enable/disable functionality
  - Support for stdio, sse, and http MCP server types
  - Automatic Claude Code configuration generation with MCP servers
  - Commands: `ais mcp add`, `ais mcp list`, `ais mcp show`, `ais mcp update`, `ais mcp remove`
  - Project commands: `ais mcp enable`, `ais mcp disable`, `ais mcp enabled`, `ais mcp sync`
  - Interactive MCP server configuration with validation
  - Environment variables and headers support for MCP servers
- **Bug Fixes**:
  - Fixed account data not showing after adding tabs
  - Fixed "switchTab is not defined" error
  - Fixed incorrect search result messages
- **Improvements**:
  - Better user experience with clearer messages
  - Modern JavaScript practices (event listeners)
  - Improved code quality and maintainability
  - 32 automated tests all passing

### v1.6.0
- **CCR (Claude Code Router) Integration**:
  - Added full support for Claude Code Router
  - Automatic generation of `~/.claude-code-router/config.json` configuration
  - Provider and Router configuration management
  - Automatic CCR Router restart after configuration changes
  - Claude Code integration with local CCR Router endpoint
  - Support for default, background, and think model routing
- **Web UI Enhancements**:
  - Added account status checking with color-coded indicators (green: available, orange: unstable, red: unavailable)
  - Status results are saved and displayed on page load
  - Real-time status checking with "状态检查" button
  - Improved account card layout with status in top-right corner
  - Enhanced visual feedback during status checks
- **Configuration Improvements**:
  - CCR accounts automatically generate both CCR and Claude configurations
  - Dynamic port reading from CCR config for Claude integration
  - Better error handling and user feedback

### v1.5.8
- **Bilingual Support (双语支持)**:
  - All CLI commands now display both English and Chinese text (所有 CLI 命令现在同时显示中英文)
  - Help messages, prompts, and output messages are bilingual (帮助信息、提示和输出消息都支持双语)
  - Better user experience for Chinese-speaking users (为中文用户提供更好的使用体验)
  - No configuration needed - works out of the box (无需配置 - 开箱即用)
  - Uses parentheses format for better clarity: `English text (中文)` (使用括号格式更清晰)

### v1.5.7
- **Droids Integration**:
  - Added full support for Droids AI assistant
  - Automatic generation of `.droids/config.json` configuration
  - Simple model configuration for Droids accounts
  - Interactive session command: `droid`
  - Enhanced `ais doctor` command with Droids configuration detection
- **UI Enhancements**:
  - Added type filter dropdown for quick account filtering
  - Color-coded account cards by type (Claude: blue, Codex: purple, Droids: green, Other: orange)
  - Left border color indicators on account cards
  - Improved visual hierarchy and user experience
- **Model Configuration Improvements**:
  - Separated model configuration for different account types
  - Claude: Complex model groups with multiple model settings
  - Codex/Droids: Simple model field for straightforward configuration
  - All model settings moved to collapsible "Advanced Configuration" section
- **Better User Guidance**:
  - Enhanced `ais use` command with clear next-step instructions
  - Type-specific usage examples for each AI assistant
  - Interactive mode prompts instead of one-time command examples

### v1.5.1
- **Codex Integration Enhancements**:
  - Added full support for Codex CLI with profile-based configuration
  - Automatic generation of `~/.codex/config.toml` profiles for Codex accounts
  - Project-level `.codex-profile` file for easy profile reference
  - Smart API URL handling: automatically adds `/v1` path if missing
  - Uses OpenAI-compatible `wire_api = "chat"` format
  - Prevents Cloudflare 400 errors with correct configuration
- **Improved User Experience**:
  - Configuration tips displayed when adding Codex accounts
  - Usage instructions shown after account creation
  - Enhanced `ais doctor` command with Codex configuration detection
  - Better duplicate profile cleanup in TOML files
- **Bug Fixes**:
  - Fixed duplicate profile key errors in Codex configuration
  - Improved profile deletion regex patterns
  - Separated Claude and Codex configuration generation logic
- **Documentation**:
  - Comprehensive Codex integration guide in README
  - Troubleshooting section for common Codex issues
  - Examples for multi-project Codex usage

### v1.5.0
- **Model Groups Management System**:
  - Refactored model configuration to use flexible Model Groups
  - Each account can have multiple model groups with different configurations
  - Quick switching between model groups with automatic Claude config updates
- **New CLI Commands**:
  - `ais model list/ls` - List all model groups for current account
  - `ais model add [name]` - Create a new model group
  - `ais model use <name>` - Switch to a different model group
  - `ais model remove/rm [name]` - Remove a model group
  - `ais model show [name]` - Show model group configuration
- **Enhancements**:
  - Enhanced account creation workflow with model group support
  - Web UI updated with collapsible model group management
  - Fixed model configuration not switching when changing accounts
  - Better color consistency in CLI output
  - DEFAULT_MODEL auto-fills other model configs when not specified
- **Backward Compatibility**:
  - Maintains support for old modelConfig structure
  - Existing accounts continue to work without migration

### v1.4.0
- **Added Web UI Management Interface**:
  - Modern single-page application with dark/light theme support
  - Bilingual support (English/Chinese), default English
  - Visual account management: CRUD operations at a glance
  - Import/Export functionality: batch manage account configurations
  - Real-time search and filter accounts
  - Custom environment variables configuration
  - Theme follows system settings automatically
  - iOS-style theme toggle switch
- **Port Optimization**:
  - UI server uses random high ports (49152-65535)
  - Automatic port conflict detection and retry
- **UI Improvements**:
  - Fixed inconsistent button positioning in account cards
  - Buttons now consistently fixed at card bottom
- **Removed Organization ID**:
  - Simplified account configuration process
  - Removed organization ID option from CLI and UI

### v1.3.0
- **Improved custom environment variables input**:
  - One-line `KEY=VALUE` format input (e.g., `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`)
  - Real-time display of added variables during configuration
  - Press Enter without input to finish adding variables
  - Better error messages and user guidance
- Enhanced documentation with detailed examples and usage instructions

### v1.2.0
- Added custom environment variables support for accounts
- Added `ais doctor` command for configuration diagnostics
- Enhanced `ais help` with all new features
- Updated installation documentation (npm as recommended method)
- Improved PATH configuration instructions
- Display custom env variables in `ais list` and `ais info`

### v1.1.0
- Added smart directory detection (works in any subdirectory)
- Automatic Claude Code `.claude/settings.local.json` generation
- Project root display in `ais info` command
- Improved cross-platform compatibility

### v1.0.0
- Initial release
- Basic account management (add, list, remove)
- Project-specific account switching
- Cross-platform support
- Interactive CLI prompts
- Account export functionality

## Future Enhancements

Potential features for future versions:
- Account validation
- Bulk import/export
- Account templates
- Environment variable export
- Account sharing (encrypted)
- Cloud sync support
- Account usage statistics

## Support

If you encounter any issues or have questions:
1. Check the troubleshooting section
2. Review existing issues
3. Create a new issue with detailed information

---

**Happy coding with your AI assistants!** 🤖
