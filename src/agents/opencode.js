const { createHash } = require('crypto');

const baseUrl = 'https://api.openai.com/v1';

function validate(account) {
  // Inline config is a trusted source for {env:...} and {file:...}. Do not
  // let imported model IDs or endpoints introduce substitutions of their own.
  if (typeof account.model !== 'string' || !account.model.trim() ||
      /[{}\x00-\x1f\x7f]/.test(account.model) ||
      ['__proto__', 'prototype', 'constructor'].includes(account.model.trim())) {
    throw new Error('请输入有效的模型 ID / A model ID is required');
  }
  const url = account.apiUrl || baseUrl;
  const valid = require('../config/validate').validateBaseUrl(url);
  if (valid !== true || /[{}]/.test(url) || /\/(chat\/completions|responses|messages)\/*$/i.test(url)) {
    throw new Error('请填写 API 根地址，例如 https://api.openai.com/v1 / Expected a base URL, without /chat/completions');
  }
}

function launchArgs(command, args, model) {
  const flags = args.includes('--') ? args.slice(0, args.indexOf('--')) : args;
  let i = 0;
  while (flags[i]?.startsWith('-')) i += flags[i] === '--log-level' ? 2 : 1;
  const action = flags[i];
  // Kilo debug config can print the expanded API key. An attached server
  // runs in another process, so it cannot use this launch's configuration.
  if (['debug', 'config', 'attach'].includes(action) || flags.some(arg => /^--attach(?:=|$)/.test(arg))) {
    throw new Error(`该命令无法使用项目账号，请直接运行 / Run native ${command} for this command`);
  }
  if (flags.some(arg => /^(-m|--model(?:=|$))/.test(arg))) {
    throw new Error('项目账号已指定模型，请移除 / Remove -m or --model or run the native CLI');
  }
  // Both CLIs prefer a resumed session's old provider over the config default.
  if (action === 'run') return [...args.slice(0, i + 1), '--model', model, ...args.slice(i + 1)];
  if (!args.length || flags.some(arg => /^(?:-c|-s|--continue|--session(?:=.*)?)$/.test(arg))) {
    return ['--model', model, ...args];
  }
  return args;
}

// OpenCode 1.x and Kilo CLI 7.x share the provider schema. Use a separate
// account-specific provider so built-in OpenAI OAuth plugins aren't selected.
function adapter(type, name, command, aliases) {
  const prefix = command.toUpperCase();
  const key = `AIS_${prefix}_API_KEY`;
  return {
    type, name, command, aliases, keyLabel: 'API Key', baseUrl, model: true, modelRequired: true,
    hint: '使用 OpenAI 兼容的 Chat Completions 接口。填写服务根地址和模型 ID，本次启动仅启用该账号。',
    hintEn: 'Use a Chat Completions base URL and model ID. Only this provider is enabled for the launch.',
    validate,
    prepare(account, args) {
      validate(account);
      const baseURL = (account.apiUrl || baseUrl).replace(/\/+$/, '');
      const fingerprint = JSON.stringify([type, account.id, account.name, baseURL]);
      const id = 'ais-' + createHash('sha256').update(fingerprint).digest('hex').slice(0, 12);
      const model = account.model.trim();
      const reference = `${id}/${model}`;
      const provider = {
        name: 'AIS',
        npm: '@ai-sdk/openai-compatible',
        env: [key],
        // A saved auth.json entry takes precedence over provider.env alone.
        options: { baseURL, apiKey: `{env:${key}}` },
        models: { [model]: { name: model } }
      };
      const config = {
        model: reference,
        small_model: reference,
        enabled_providers: [id],
        provider: { [id]: provider }
      };
      return {
        args: launchArgs(command, args, reference),
        env: {
          [key]: account.apiKey,
          [`${prefix}_CONFIG_CONTENT`]: JSON.stringify(config)
        },
        unset: [`${prefix}_PROVIDER`, `${prefix}_MODEL`, `${prefix}_API_KEY`]
      };
    }
  };
}

module.exports = [
  adapter('OpenCode', 'OpenCode', 'opencode', ['oc']),
  adapter('Kilo', 'Kilo CLI', 'kilo', ['kilocode'])
];
