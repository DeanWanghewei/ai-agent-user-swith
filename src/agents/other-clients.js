module.exports = [
  {
    type: 'Qoder', name: 'Qoder CLI', command: 'qoder', aliases: ['qodercli'],
    keyLabel: 'QODER_PERSONAL_ACCESS_TOKEN', baseUrl: null, model: false, modelRequired: false,
    hint: '使用 Qoder 个人访问令牌（PAT）。仅本次启动优先使用该令牌，保留原有登录。',
    hintEn: 'Use a Qoder personal access token (PAT). It takes precedence over saved login for this launch.',
    prepare(account, args) {
      // Qoder refuses to authenticate when both credential types are set.
      return { args, env: { QODER_PERSONAL_ACCESS_TOKEN: account.apiKey }, unset: ['QODER_SERVICE_ACCOUNT_KEY'] };
    }
  },
  {
    type: 'CodeBuddy', name: 'CodeBuddy Code (CN)', command: 'codebuddy', aliases: [],
    keyLabel: 'CODEBUDDY_API_KEY', baseUrl: null, model: false, modelRequired: false,
    hint: '使用 CodeBuddy 中国版 API Key。原生 apiKeyHelper 或 models.json 可能影响认证和模型路由。',
    hintEn: 'Use a CodeBuddy China API key. Native apiKeyHelper or models.json settings can affect authentication and routing.',
    prepare(account, args) {
      return {
        args,
        env: { CODEBUDDY_API_KEY: account.apiKey, CODEBUDDY_INTERNET_ENVIRONMENT: 'internal' },
        unset: ['CODEBUDDY_AUTH_TOKEN', 'CODEBUDDY_CUSTOM_HEADERS', 'CODEBUDDY_BASE_URL',
          'CODEBUDDY_MODEL', 'CODEBUDDY_SMALL_FAST_MODEL', 'CODEBUDDY_BIG_SLOW_MODEL', 'CODEBUDDY_CODE_SUBAGENT_MODEL']
      };
    }
  }
];
