// Launcher-only clients. Commands, argument policies and environment keys
// come from this registry, never from an imported account or a project.
const OPENAI = 'https://api.openai.com/v1';

function hasOption(args, pattern) {
  const end = args.indexOf('--');
  return args.slice(0, end < 0 ? args.length : end).some(arg => pattern.test(arg));
}

function tokenClient(metadata, options = {}) {
  const { fixed = {}, unset = [], modelKey } = options;
  return {
    aliases: [], baseUrl: null, model: !!modelKey, modelRequired: false, ...metadata,
    prepare(account, args) {
      const env = { ...fixed, [metadata.keyLabel]: account.apiKey };
      if (modelKey && account.model) env[modelKey] = account.model;
      return { args, env, unset: modelKey ? [...unset, modelKey] : unset };
    }
  };
}

const openAIKeys = ['OPENAI_ORGANIZATION', 'OPENAI_ORG_ID', 'OPENAI_PROJECT_ID',
  'OPENAI_API_VERSION', 'OPENAI_API_TYPE', 'OPENAI_BASE_URL', 'OPENAI_API_BASE'];

function chatEndpoint(account) {
  const url = (account.apiUrl || OPENAI).replace(/\/+$/, '');
  if (/\/(?:chat\/completions|responses|messages)$/i.test(url)) {
    throw new Error('请填写服务根地址，例如 https://host/v1 / Use the API base, without the request path');
  }
  return url;
}

module.exports = [
  {
    type: 'Kimi', name: 'Kimi Code CLI', command: 'kimi', aliases: ['kimi-code'],
    keyLabel: 'KIMI_MODEL_API_KEY', baseUrl: 'https://api.kimi.com/coding/v1',
    model: true, modelRequired: false, modelPlaceholder: 'kimi-for-coding',
    hint: '使用支持 KIMI_MODEL_* 的 Kimi Code CLI。默认模型 kimi-for-coding，接口使用 Kimi 协议。',
    hintEn: 'Requires Kimi Code CLI with KIMI_MODEL_* support. Uses the Kimi protocol and defaults to kimi-for-coding.',
    validate: chatEndpoint,
    prepare(account, args) {
      if (hasOption(args, /^(?:-m|--model)(?:=|$)/)) {
        throw new Error('请在 AIS 账号中设置 Kimi 模型，原生 -m 会改用其他提供商 / Set the Kimi model in AIS');
      }
      return {
        args, env: {
          KIMI_MODEL_API_KEY: account.apiKey, KIMI_MODEL_NAME: account.model || 'kimi-for-coding',
          KIMI_MODEL_BASE_URL: (account.apiUrl || this.baseUrl).replace(/\/+$/, ''),
          KIMI_MODEL_PROVIDER_TYPE: 'kimi'
        },
        unset: ['KIMI_CODE_CUSTOM_HEADERS', 'KIMI_MODEL_DISPLAY_NAME', 'KIMI_API_KEY', 'KIMI_BASE_URL']
      };
    }
  },
  tokenClient({
    type: 'Copilot', name: 'GitHub Copilot CLI', command: 'copilot', aliases: ['github-copilot'],
    keyLabel: 'COPILOT_GITHUB_TOKEN',
    hint: '使用有 Copilot Requests 权限的 GitHub 细粒度令牌。已有 BYOK 提供商配置可能覆盖模型路由。',
    hintEn: 'Use a fine-grained GitHub token with Copilot Requests permission. Existing BYOK files may control model routing.'
  }, {
    modelKey: 'COPILOT_MODEL',
    unset: ['COPILOT_PROVIDER_BASE_URL', 'COPILOT_PROVIDER_TYPE', 'COPILOT_PROVIDER_API_KEY',
      'COPILOT_PROVIDER_BEARER_TOKEN', 'COPILOT_PROVIDER_WIRE_API', 'COPILOT_PROVIDER_MODEL',
      'COPILOT_PROVIDER_AZURE_API_VERSION', 'COPILOT_GITHUB_HOST']
  }),
  {
    type: 'Cursor', name: 'Cursor CLI', command: 'cursor', binary: 'cursor-agent', aliases: ['cursor-agent'],
    keyLabel: 'CURSOR_API_KEY', baseUrl: null, model: true, modelRequired: false,
    hint: '使用 Cursor API Key，启动 cursor-agent，不切换编辑器登录。',
    hintEn: 'Uses a Cursor API key with cursor-agent. The editor login is separate.',
    prepare(account, args) {
      if (hasOption(args, /^--api-key(?:=|$)/)) throw new Error('请移除 --api-key / Use the Cursor key saved in AIS');
      const model = account.model && !hasOption(args, /^--model(?:=|$)/) ? ['--model', account.model] : [];
      return { args: [...model, ...args], env: { CURSOR_API_KEY: account.apiKey } };
    }
  },
  tokenClient({ type: 'Amp', name: 'Amp CLI', command: 'amp', keyLabel: 'AMP_API_KEY' },
    { unset: ['AMP_URL'] }),
  tokenClient({
    type: 'Factory', name: 'Factory Droid', command: 'factory', binary: 'droid', aliases: ['factory-droid'],
    keyLabel: 'FACTORY_API_KEY',
    hint: 'Factory 官方密钥。使用 ais factory exec -m <模型> 为单次任务选择模型。',
    hintEn: 'Factory API key. Select a model for a task with ais factory exec -m <model>.'
  }),
  tokenClient({ type: 'Continue', name: 'Continue CLI', command: 'cn', aliases: ['continue'],
    keyLabel: 'CONTINUE_API_KEY', hint: 'Continue Hub 令牌，模型和提供商沿用原生配置。',
    hintEn: 'Continue Hub token. Models and providers follow your native configuration.' }),
  tokenClient({ type: 'Vibe', name: 'Mistral Vibe', command: 'vibe', aliases: ['mistral'],
    keyLabel: 'MISTRAL_API_KEY', hint: '如指定模型，请填写 Vibe 已配置的模型别名。',
    hintEn: 'For the model, enter a configured Vibe model alias.' },
    { modelKey: 'VIBE_ACTIVE_MODEL', fixed: { VIBE_AUTH_MECHANISM: 'api_key' } }),
  {
    type: 'Aider', name: 'Aider', command: 'aider', aliases: [], keyLabel: 'OPENAI_API_KEY',
    baseUrl: OPENAI, model: true, modelRequired: true, modelPlaceholder: 'gpt-4o',
    hint: 'OpenAI 兼容接口。自动为模型加上 openai/ 前缀，请填写服务端的模型 ID。',
    hintEn: 'OpenAI-compatible API. Enter the model ID. AIS adds the openai/ prefix.',
    validate: chatEndpoint,
    prepare(account, args) {
      if (hasOption(args, /^--(?:openai-api-(?:base|key)|api-key)(?:=|$)/)) {
        throw new Error('请通过 AIS 设置 Aider 地址和密钥 / Set the endpoint and key in AIS');
      }
      const base = chatEndpoint(account);
      const model = account.model.startsWith('openai/') ? account.model : 'openai/' + account.model;
      return { args, env: {
        OPENAI_API_KEY: account.apiKey, OPENAI_API_BASE: base, OPENAI_BASE_URL: base,
        AIDER_OPENAI_API_BASE: base, AIDER_OPENAI_API_KEY: account.apiKey, AIDER_MODEL: model
      }, unset: [...openAIKeys, 'AIDER_API_KEY', 'AIDER_OPENAI_API_TYPE', 'AIDER_OPENAI_ORGANIZATION_ID'] };
    }
  },
  {
    type: 'Goose', name: 'Goose', command: 'goose', aliases: [], keyLabel: 'OPENAI_API_KEY',
    baseUrl: OPENAI, model: true, modelRequired: true, modelPlaceholder: 'gpt-4o',
    hint: '使用 Goose 的 OpenAI 提供商和 Chat Completions 接口，填写包含版本号的根地址。',
    hintEn: 'Uses Goose’s OpenAI provider with Chat Completions. Include the API version in the base URL.',
    validate: chatEndpoint,
    prepare(account, args) {
      const url = new URL(chatEndpoint(account));
      const prefix = url.pathname.replace(/^\/+|\/+$/g, '') || 'v1';
      return { args, env: {
        GOOSE_PROVIDER: 'openai', GOOSE_MODEL: account.model,
        OPENAI_API_KEY: account.apiKey, OPENAI_HOST: url.origin, OPENAI_BASE_PATH: prefix + '/chat/completions'
      }, unset: [...openAIKeys, 'GOOSE_PROVIDER__HOST', 'GOOSE_PROVIDER__API_KEY', 'GOOSE_LEAD_PROVIDER',
        'GOOSE_LEAD_MODEL', 'GOOSE_WORKER_PROVIDER', 'GOOSE_WORKER_MODEL'] };
    }
  }
];
