const { agentFor, validateAgent } = require('../agents');
const { ACCOUNT_TYPE_VALUES } = require('../constants');

function validateBaseUrl(value, type) {
  if (value == null || value === '') return true;
  const invalid = 'Invalid Base URL / 请输入 http(s) 服务地址，不要包含密钥、参数或片段';
  if (typeof value !== 'string' || !/^https?:\/\/[^/]/i.test(value) || /[\s?#\\\x00-\x1f\x7f]/.test(value)) return invalid;
  try {
    const url = new URL(value);
    if (url.username || url.password) return invalid;
    // The native clients append their own request paths. A copied request
    // endpoint here would produce a duplicated suffix at launch.
    const pathname = url.pathname.replace(/\/+$/, '');
    if (type === 'Codex' || type === 'Claude') {
      const endpoint = pathname.match(/\/v1\/(responses|messages|chat\/completions)$/i);
      if (endpoint) {
        const suffix = type === 'Codex' ? '/' + endpoint[1] : endpoint[0];
        const api = type === 'Codex' ? 'Responses API' : 'Messages API';
        return `Base URL 请去掉末尾的 ${suffix}，确认服务支持 ${api} / Remove ${suffix} and check ${api} support`;
      }
    }
    return true;
  } catch {
    return invalid;
  }
}

function validateAccount(account, root) {
  if (!ACCOUNT_TYPE_VALUES.includes(account.type)) throw new Error('Unknown account type / 未知账号类型');
  if (typeof account.apiKey !== 'string' || !account.apiKey.trim() || /[\r\n\0]/.test(account.apiKey)) {
    throw new Error('Invalid API key / 请输入非空的单行密钥');
  }
  if (account.customEnv != null) {
    const env = account.customEnv;
    if (typeof env !== 'object' || Array.isArray(env) ||
        Object.entries(env).some(([key, value]) => !key || /[=\0\r\n]/.test(key) ||
          !['string', 'boolean', 'number'].includes(typeof value) || String(value).includes('\0'))) {
      throw new Error('Invalid custom environment / 自定义环境变量应为键值对，请检查账号配置');
    }
  }
  if (account.modelGroups != null) {
    const groups = account.modelGroups;
    if (typeof groups !== 'object' || Array.isArray(groups) ||
        Object.values(groups).some(group => !group || typeof group !== 'object' || Array.isArray(group))) {
      throw new Error('Invalid model groups / 模型组配置无效');
    }
  }
  const validUrl = validateBaseUrl(account.apiUrl, account.type);
  if (validUrl !== true) throw new Error(validUrl);
  const agent = agentFor(account.type);
  if (agent) return validateAgent(agent, account);
  if (account.type === 'Codex') {
    const CodexGenerator = require('../generators/codex-generator');
    new CodexGenerator(root).describe(account);
  }
  if (account.type === 'Claude' && account.authMode && !['token', 'apiKey'].includes(account.authMode)) {
    throw new Error('Invalid auth mode / 认证方式应为 apiKey 或 token');
  }
}

module.exports = { validateBaseUrl, validateAccount };
