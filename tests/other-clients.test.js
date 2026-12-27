const { test } = require('node:test');
const assert = require('node:assert/strict');
const { prepareLaunch, validateAgent } = require('../src/agents');
const clients = require('../src/agents/other-clients');

test('Qoder uses only the selected PAT without changing the parent login environment', () => {
  const agent = clients.find(client => client.type === 'Qoder');
  const parent = Object.freeze({
    QODER_SERVICE_ACCOUNT_KEY: 'fake-service-key', QODER_PERSONAL_ACCESS_TOKEN: 'fake-old-pat',
    QODER_CONFIG_DIR: '/fake/qoder'
  });
  const launch = prepareLaunch(agent, { apiKey: 'fake-new-pat' }, ['-p', 'status'], parent);
  assert.deepEqual(launch, {
    command: 'qoder', args: ['-p', 'status'],
    env: { QODER_PERSONAL_ACCESS_TOKEN: 'fake-new-pat', QODER_CONFIG_DIR: '/fake/qoder' }
  });
});

test('CodeBuddy uses the China API key and drops inherited credentials and gateway overrides', () => {
  const agent = clients.find(client => client.type === 'CodeBuddy');
  const parent = Object.freeze({
    CODEBUDDY_AUTH_TOKEN: 'fake-token', CODEBUDDY_API_KEY: 'fake-old-key',
    CODEBUDDY_CUSTOM_HEADERS: 'Authorization: fake', CODEBUDDY_BASE_URL: 'https://example.invalid',
    CODEBUDDY_INTERNET_ENVIRONMENT: 'selfhosted', CODEBUDDY_MODEL: 'custom',
    CODEBUDDY_SMALL_FAST_MODEL: 'custom', CODEBUDDY_BIG_SLOW_MODEL: 'custom',
    CODEBUDDY_CODE_SUBAGENT_MODEL: 'custom', CODEBUDDY_IS_SANDBOX: '0'
  });
  const launch = prepareLaunch(agent, { apiKey: 'fake-cn-key' }, ['-p', 'hello'], parent);
  assert.deepEqual(launch, {
    command: 'codebuddy', args: ['-p', 'hello'],
    env: { CODEBUDDY_API_KEY: 'fake-cn-key', CODEBUDDY_INTERNET_ENVIRONMENT: 'internal', CODEBUDDY_IS_SANDBOX: '0' }
  });
});

test('Qoder and CodeBuddy reject unhandled account options', () => {
  for (const agent of clients) {
    assert.throws(() => validateAgent(agent, { apiUrl: 'https://example.invalid' }), /--base-url/);
    assert.throws(() => validateAgent(agent, { model: 'unsupported' }), /--model/);
  }
});
