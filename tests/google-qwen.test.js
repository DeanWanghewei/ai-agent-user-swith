const assert = require('node:assert/strict');
const { test } = require('node:test');
const [gemini, qwen] = require('../src/agents/google-qwen');

const apiKey = 'fake-ais-key';

function launch(agent, account, args, previous) {
  const plan = agent.prepare(Object.freeze({ apiKey, ...account }), Object.freeze(args));
  assert.ok(!plan.args.join(' ').includes(apiKey));
  const env = { ...previous };
  for (const key of plan.unset || []) delete env[key];
  return { args: plan.args, env: { ...env, ...plan.env } };
}

test('Gemini uses the bound API key over a prior Google login or Vertex environment', () => {
  const { args, env } = launch(gemini, {}, ['-p', 'hello'], {
    GEMINI_CLI_AUTH_OVERRIDE: 'oauth-personal',
    GOOGLE_API_KEY: 'previous', GOOGLE_GENAI_USE_GCA: 'true', GOOGLE_GENAI_USE_VERTEXAI: 'true',
    GEMINI_CLI_CUSTOM_HEADERS: 'Authorization: previous', GOOGLE_GENAI_API_VERSION: 'v1alpha',
    GEMINI_MODEL: 'old-model', GOOGLE_GEMINI_BASE_URL: 'https://old.invalid', LANG: 'zh_CN'
  });
  assert.deepEqual(args, ['-p', 'hello']);
  assert.deepEqual(env, {
    LANG: 'zh_CN', GEMINI_API_KEY: apiKey, GEMINI_CLI_AUTH_OVERRIDE: 'gemini-api-key',
    GOOGLE_GEMINI_BASE_URL: 'https://generativelanguage.googleapis.com'
  });
});

test('Gemini preserves proxy prefixes and separates the version appended by the SDK', () => {
  const account = { apiUrl: 'http://127.0.0.1:9898/gemini/v1beta/', model: 'gemini-2.5-flash' };
  const { args, env } = launch(gemini, account, ['-m', 'override']);
  assert.equal(env.GOOGLE_GEMINI_BASE_URL, 'http://127.0.0.1:9898/gemini');
  assert.equal(env.GOOGLE_GENAI_API_VERSION, 'v1beta');
  assert.equal(env.GEMINI_MODEL, account.model);
  assert.deepEqual(args, ['-m', 'override']);
  gemini.validate({ apiUrl: 'http://[::1]:9000' });
  gemini.validate({ apiUrl: 'https://example.com/gemini' });
  assert.throws(() => gemini.validate({ apiUrl: 'http://localhost.example.com' }), /HTTPS/);
  assert.throws(() => gemini.validate({ apiUrl: 'https://example.com/v1/models/gemini:generateContent' }), /models/);
});

test('Qwen isolates existing providers and selects DashScope by default', () => {
  const { args, env } = launch(qwen, {}, ['-p', 'hello'], {
    OPENAI_API_KEY: 'previous', OPENAI_BASE_URL: 'https://old.invalid', OPENAI_MODEL: 'old-model',
    QWEN_DEFAULT_AUTH_TYPE: 'qwen-oauth', OPENAI_ORG_ID: 'old-org'
  });
  assert.deepEqual(env, {
    OPENAI_API_KEY: apiKey, OPENAI_MODEL: 'qwen3-coder-plus',
    OPENAI_BASE_URL: 'https://dashscope.aliyuncs.com/compatible-mode/v1'
  });
  assert.deepEqual(args, ['--bare', '--auth-type', 'openai', '--openai-base-url', env.OPENAI_BASE_URL, '-p', 'hello']);
});

test('Qwen supports a custom OpenAI-compatible endpoint and native model overrides', () => {
  const account = { apiUrl: 'http://localhost:9898/v1/', model: 'local-model' };
  const native = ['--bare', '--model=override', '--', '--auth-type'];
  const { args, env } = launch(qwen, account, native);
  assert.equal(env.OPENAI_BASE_URL, 'http://localhost:9898/v1');
  assert.equal(env.OPENAI_MODEL, account.model);
  assert.deepEqual(args.slice(-native.length), native);
  assert.equal(args.filter(arg => arg === '--bare').length, 1);
  assert.throws(() => qwen.validate({ apiUrl: 'https://example.com/v1/chat/completions/' }), /Chat Completions/);
  assert.throws(() => qwen.validate({ apiUrl: 'https://example.com/v1/responses' }), /Chat Completions/);
});

test('Qwen rejects conflicting native auth flags without echoing supplied secrets', () => {
  for (const args of [
    ['--openai-api-key', apiKey], ['--openaiApiKey=' + apiKey], ['--openai-base-url=https://old.invalid'],
    ['--auth-type', 'qwen-oauth'], ['--no-bare'], ['--bare=false'], ['--bare', 'false']
  ]) {
    assert.throws(() => qwen.prepare({ apiKey }, args), error =>
      error.message.includes('AIS') && !error.message.includes(apiKey));
  }
});
