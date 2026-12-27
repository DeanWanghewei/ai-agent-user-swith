const GEMINI_URL = 'https://generativelanguage.googleapis.com';
const QWEN_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const QWEN_MODEL = 'qwen3-coder-plus';

function geminiEndpoint(account) {
  const url = new URL(account.apiUrl || GEMINI_URL);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('Gemini 仅允许 HTTPS 或本机 HTTP 地址 / Use HTTPS or localhost HTTP for Gemini');
  }
  const path = url.pathname.replace(/\/+$/, '');
  if (/\/models(?:\/|$)/.test(path)) {
    throw new Error('Gemini 地址请去掉 /models 及后续路径 / Remove /models and the request path');
  }
  // The Google SDK appends the API version to the base URL itself.
  const version = path.match(/\/(v1(?:alpha|beta)?)$/);
  return {
    GOOGLE_GEMINI_BASE_URL: url.origin + (version ? path.slice(0, version.index) : path),
    ...(version && { GOOGLE_GENAI_API_VERSION: version[1] })
  };
}

function qwenEndpoint(account) {
  const url = (account.apiUrl || QWEN_URL).replace(/\/+$/, '');
  if (/\/(?:chat\/completions|responses)$/i.test(url)) {
    throw new Error('Qwen 请填写 Chat Completions 服务根地址，如 /v1 / Use a Chat Completions base URL such as https://example.com/v1');
  }
  return url;
}

function conflictsWithQwenAccount(arg, index, options) {
  // Qwen accepts both kebab-case and camelCase names.
  if (/^--(?:auth-?type|openai-?(?:api-?key|base-?url)|no-bare)(?:=|$)/i.test(arg)) return true;
  return arg === '--bare' ? options[index + 1] === 'false' : /^--bare=(?!true$)/.test(arg);
}

module.exports = [
  {
    type: 'Gemini', name: 'Gemini CLI', command: 'gemini', aliases: [],
    keyLabel: 'GEMINI_API_KEY', baseUrl: GEMINI_URL, model: true, modelRequired: false,
    hint: 'Gemini 原生 API，支持 HTTPS 或本机 HTTP，模型留空沿用 CLI 默认值。',
    hintEn: 'Use the Gemini API over HTTPS or local HTTP. Leave the model blank for the CLI default.',
    validate(account) {
      geminiEndpoint(account);
    },
    prepare(account, args) {
      return {
        args,
        env: {
          GEMINI_API_KEY: account.apiKey,
          // Gemini CLI 0.73 reads this once, before the saved user login.
          GEMINI_CLI_AUTH_OVERRIDE: 'gemini-api-key',
          ...geminiEndpoint(account),
          ...(account.model && { GEMINI_MODEL: account.model })
        },
        unset: [
          'GOOGLE_API_KEY', 'GOOGLE_GENAI_USE_GCA', 'GOOGLE_GENAI_USE_VERTEXAI',
          'GOOGLE_VERTEX_BASE_URL', 'GEMINI_CLI_USE_COMPUTE_ADC', 'GEMINI_CLI_CUSTOM_HEADERS',
          'GEMINI_API_KEY_AUTH_MECHANISM', 'GOOGLE_GENAI_API_VERSION', 'GEMINI_MODEL'
        ]
      };
    }
  },
  {
    type: 'Qwen', name: 'Qwen Code', command: 'qwen', aliases: [],
    keyLabel: 'OPENAI_API_KEY', baseUrl: QWEN_URL, model: true, modelRequired: false,
    hint: '默认国内百炼 qwen3-coder-plus。使用 --bare 隔离已有服务配置，跳过偏好、扩展和 MCP 自动加载。',
    hintEn: 'Defaults to DashScope China and qwen3-coder-plus. --bare skips saved providers, preferences, extensions and MCP discovery.',
    validate(account) {
      qwenEndpoint(account);
    },
    prepare(account, args) {
      const options = args.includes('--') ? args.slice(0, args.indexOf('--')) : args;
      if (options.some(conflictsWithQwenAccount)) {
        throw new Error('请保留 --bare 并通过 AIS 账号设置 Qwen 认证和地址 / Keep --bare and configure Qwen authentication and endpoint in AIS');
      }
      // Without --bare, a matching entry in settings.modelProviders can
      // silently take precedence even over an explicit --openai-base-url.
      const bare = options.some(arg => arg === '--bare' || arg === '--bare=true');
      const baseUrl = qwenEndpoint(account);
      return {
        args: [...(bare ? [] : ['--bare']), '--auth-type', 'openai', '--openai-base-url', baseUrl, ...args],
        env: {
          OPENAI_API_KEY: account.apiKey,
          OPENAI_BASE_URL: baseUrl,
          OPENAI_MODEL: account.model || QWEN_MODEL
        },
        unset: ['OPENAI_ORGANIZATION', 'OPENAI_ORG_ID', 'OPENAI_PROJECT_ID', 'QWEN_DEFAULT_AUTH_TYPE']
      };
    }
  }
];
